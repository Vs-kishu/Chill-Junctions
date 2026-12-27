/**
 * One-time import of the old Appwrite app's data into the new database.
 *
 *   npm run import:appwrite              dry run: reads Appwrite, writes nothing
 *   npm run import:appwrite -- --commit  copies users, posts, likes, saves, images
 *
 * Reads Appwrite settings (VITE_AW_*) from .env.appwrite and APPWRITE_API_KEY,
 * DATABASE_URL and CLOUDINARY_URL from .env.production. Safe to run again:
 * users and posts that were already imported (by legacy_id) are skipped.
 *
 * Passwords: Appwrite's Argon2 hashes are copied as they are; sign-in accepts
 * them and replaces them with bcrypt on the user's first sign-in.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import dotenv from 'dotenv';

const COMMIT = process.argv.includes('--commit');

// ---------------------------------------------------------------- settings

// Overridable for a test run against a local database.
const AW_FILE = process.env.IMPORT_SOURCE_ENV ?? '.env.appwrite';
const TARGET_FILE = process.env.IMPORT_TARGET_ENV ?? '.env.production';
for (const file of [AW_FILE, TARGET_FILE]) {
  if (!fs.existsSync(file)) throw new Error(`${file} not found (run from server/)`);
}
const aw = dotenv.parse(fs.readFileSync(AW_FILE));
const prod = dotenv.parse(fs.readFileSync(TARGET_FILE));
if (!prod.APPWRITE_API_KEY) throw new Error('Add APPWRITE_API_KEY to .env.production');

// The app modules read process.env when they load, so it is set before importing them.
Object.assign(process.env, prod);
// A sleeping Neon database plus a slow connection can take longer than Prisma's 5 s default.
if (!/[?&]connect_timeout=/.test(process.env.DATABASE_URL ?? '')) {
  process.env.DATABASE_URL += (process.env.DATABASE_URL!.includes('?') ? '&' : '?') + 'connect_timeout=60&pool_timeout=60';
}
const { prisma } = await import('../src/db.js');
const { v2: cloudinary } = await import('cloudinary');
const { imageUrlFor } = await import('../src/storage.js');
const bcrypt = (await import('bcryptjs')).default;

const AW = {
  url: aw.VITE_AW_URL.replace(/\/+$/, ''),
  project: aw.VITE_AW_PROJECT_ID,
  db: aw.VITE_AW_DATABASE_ID,
  bucket: aw.VITE_AW_STORAGE_ID,
  users: aw.VITE_AW_USER_COLLECTION_ID,
  posts: aw.VITE_AW_POST_COLLECTION_ID,
  saves: aw.VITE_AW_SAVES_COLLECTION_ID,
  key: prod.APPWRITE_API_KEY,
};

// ---------------------------------------------------------------- Appwrite REST

type Doc = Record<string, any> & { $id: string; $createdAt: string; $updatedAt: string };

/** fetch that retries network failures (slow or flaky connections), not HTTP errors. */
async function fetchWithRetry(url: string, init: RequestInit, attempts = 6): Promise<Response> {
  for (let i = 1; ; i++) {
    try {
      return await fetch(url, init);
    } catch (error) {
      if (i >= attempts) throw error;
      const wait = 2000 * i;
      console.log(`  (network error, retrying in ${wait / 1000}s: ${(error as Error).cause ?? error})`);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

async function awFetch(path: string, query: object[] = []) {
  const qs = query.map((q) => 'queries[]=' + encodeURIComponent(JSON.stringify(q))).join('&');
  const res = await fetchWithRetry(`${AW.url}${path}${qs ? '?' + qs : ''}`, {
    headers: { 'X-Appwrite-Project': AW.project, 'X-Appwrite-Key': AW.key },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(`Appwrite ${res.status} on ${path}: ${body.message ?? res.statusText}`);
  }
  return res;
}

/** Every record of a list endpoint, 100 at a time. */
async function listAll(path: string, field: string, select?: string[]): Promise<Doc[]> {
  const all: Doc[] = [];
  for (;;) {
    const query: object[] = [{ method: 'limit', values: [100] }];
    if (all.length) query.push({ method: 'cursorAfter', values: [all[all.length - 1].$id] });
    if (select) query.push({ method: 'select', values: select });
    const page = ((await (await awFetch(path, query)).json()) as Record<string, Doc[]>)[field];
    all.push(...page);
    if (page.length < 100) return all;
  }
}

/** Relationship values come back as ids or as (partial) documents depending on the Appwrite version. */
const refId = (v: any): string | null => (typeof v === 'string' ? v : v?.$id ?? null);
const refIds = (v: any): string[] => (Array.isArray(v) ? v.map(refId).filter((x): x is string => !!x) : []);

async function listDocs(collection: string, relations: string[]) {
  const path = `/databases/${AW.db}/collections/${collection}/documents`;
  try {
    return await listAll(path, 'documents', ['*', ...relations.map((r) => `${r}.$id`)]);
  } catch {
    // Older servers return relationships without select (and may reject it).
    return listAll(path, 'documents');
  }
}

async function downloadFile(fileId: string) {
  const res = await awFetch(`/storage/buckets/${AW.bucket}/files/${fileId}/download`);
  return Buffer.from(await res.arrayBuffer());
}

// ---------------------------------------------------------------- read everything

console.log(`${COMMIT ? 'IMPORT' : 'DRY RUN (nothing is written)'} from Appwrite project ${AW.project} into ${new URL(prod.DATABASE_URL).host}\n`);

// One at a time: kinder to a slow connection than five parallel requests.
const accounts = await listAll('/users', 'users');
const profiles = await listDocs(AW.users, []);
const posts = await listDocs(AW.posts, ['user', 'likes']);
const saves = await listDocs(AW.saves, ['user', 'post']);
const files = await listAll(`/storage/buckets/${AW.bucket}/files`, 'files');
const fileById = new Map(files.map((f) => [f.$id, f]));
const accountById = new Map(accounts.map((a) => [a.$id, a]));

console.log('Found in Appwrite:');
console.log(`  login accounts   ${accounts.length}`);
console.log(`  profiles         ${profiles.length}`);
console.log(`  posts            ${posts.length}`);
console.log(`  saves            ${saves.length}`);
const totalBytes = files.reduce((n, f) => n + (f.sizeOriginal ?? 0), 0);
console.log(`  stored files     ${files.length} (${(totalBytes / 1024 / 1024).toFixed(1)} MB)`);
console.log(`  likes            ${posts.reduce((n, p) => n + refIds(p.likes).length, 0)}`);
console.log(`  profile fields   ${Object.keys(profiles[0] ?? {}).filter((k) => !k.startsWith('$')).join(', ')}`);
console.log(`  post fields      ${Object.keys(posts[0] ?? {}).filter((k) => !k.startsWith('$')).join(', ')}`);
const hashes = new Map<string, number>();
for (const a of accounts) hashes.set(a.hash || '(none)', (hashes.get(a.hash || '(none)') ?? 0) + 1);
console.log(`  password formats ${[...hashes].map(([h, n]) => `${h}: ${n}`).join(', ')}\n`);

// ---------------------------------------------------------------- plan users

type PlannedUser = {
  legacyId: string;
  name: string;
  username: string;
  email: string;
  passwordHash: string | null; // null: no usable password (cannot sign in)
  imageFileId: string | null;
  bio: string;
  createdAt: Date;
  updatedAt: Date;
};

const problems: string[] = [];
const existingEmails = new Map(
  (await prisma.user.findMany({ select: { id: true, email: true, legacyId: true } })).map((u) => [u.email, u])
);
const takenUsernames = new Set((await prisma.user.findMany({ select: { username: true } })).map((u) => u.username));

function uniqueUsername(wanted: string) {
  const base = (wanted || 'user').trim().replace(/\s+/g, '').slice(0, 45) || 'user';
  let name = base;
  for (let i = 2; takenUsernames.has(name); i++) name = `${base}${i}`;
  takenUsernames.add(name);
  return name;
}

const plannedUsers: PlannedUser[] = [];
const linkToExisting = new Map<string, string>(); // Appwrite profile id -> existing new-db user id
const previouslyImported = new Set<string>();
const sameEmailAs = new Map<string, string>(); // duplicate Appwrite profile id -> first profile id with that email
const firstProfileForEmail = new Map<string, string>();
for (const p of profiles) {
  const account = p.accountId ? accountById.get(p.accountId) : undefined;
  const email = String(account?.email || p.email || '').trim().toLowerCase();
  if (!email) {
    problems.push(`profile ${p.$id} (${p.name}) has no email: skipped`);
    continue;
  }
  const existing = existingEmails.get(email);
  if (existing) {
    if (existing.legacyId === p.$id) previouslyImported.add(p.$id);
    linkToExisting.set(p.$id, existing.id);
    continue;
  }
  const first = firstProfileForEmail.get(email);
  if (first) {
    sameEmailAs.set(p.$id, first);
    problems.push(`profile ${p.$id} repeats the email ${email}: merged into the first profile`);
    continue;
  }
  firstProfileForEmail.set(email, p.$id);

  const hash = account?.hash === 'argon2' && String(account.password).startsWith('$argon2') ? account.password : null;
  if (!account) problems.push(`profile ${p.$id} (${email}) has no login account: imported without a password`);
  else if (!hash) problems.push(`account ${email} uses password format "${account.hash}": imported without a password`);

  const isUploaded = p.imageId && fileById.has(p.imageId) && !String(p.imageUrl ?? '').includes('/avatars/');
  plannedUsers.push({
    legacyId: p.$id,
    name: String(p.name || account?.name || email.split('@')[0]).trim().slice(0, 100),
    username: uniqueUsername(p.username || email.split('@')[0]),
    email,
    passwordHash: hash,
    imageFileId: isUploaded ? p.imageId : null,
    bio: String(p.bio ?? '').slice(0, 2200),
    createdAt: new Date(p.$createdAt),
    updatedAt: new Date(p.$updatedAt),
  });
}
const renamed = plannedUsers.filter((u) => {
  const p = profiles.find((x) => x.$id === u.legacyId)!;
  return p.username && p.username.trim() !== u.username;
});

console.log('Plan:');
console.log(`  users to create        ${plannedUsers.length}`);
console.log(`  imported before        ${previouslyImported.size}`);
console.log(`  already in new site    ${linkToExisting.size - previouslyImported.size} (same email; their old posts go to that account)`);
console.log(`  with old password      ${plannedUsers.filter((u) => u.passwordHash).length}`);
console.log(`  with profile photo     ${plannedUsers.filter((u) => u.imageFileId).length}`);
if (renamed.length) console.log(`  usernames changed      ${renamed.map((u) => u.username).join(', ')} (taken or invalid)`);

// ---------------------------------------------------------------- plan posts

const alreadyImported = new Set(
  (await prisma.post.findMany({ where: { legacyId: { not: null } }, select: { legacyId: true } })).map((p) => p.legacyId)
);
const profileIds = new Set(profiles.filter((p) => linkToExisting.has(p.$id) || sameEmailAs.has(p.$id) || plannedUsers.some((u) => u.legacyId === p.$id)).map((p) => p.$id));
const postsToImport = posts.filter((p) => {
  if (alreadyImported.has(p.$id)) return false;
  const author = refId(p.user);
  if (!author || !profileIds.has(author)) {
    problems.push(`post ${p.$id} has no known author: skipped`);
    return false;
  }
  if (!p.imageId || !fileById.has(p.imageId)) {
    problems.push(`post ${p.$id} ("${String(p.caption).slice(0, 30)}") has no image file: skipped`);
    return false;
  }
  return true;
});
const imageBytes = postsToImport.reduce((n, p) => n + (fileById.get(p.imageId)?.sizeOriginal ?? 0), 0);
console.log(`  posts to create        ${postsToImport.length} (${alreadyImported.size} imported before)`);
console.log(`  images to upload       ${postsToImport.length + plannedUsers.filter((u) => u.imageFileId).length} (${(imageBytes / 1024 / 1024).toFixed(1)} MB of post images)`);
console.log(`  saves to create        ${saves.length} (duplicates are skipped)`);

if (problems.length) {
  console.log(`\nNotes (${problems.length}):`);
  for (const p of problems.slice(0, 40)) console.log('  - ' + p);
  if (problems.length > 40) console.log(`  ... and ${problems.length - 40} more`);
}

if (!COMMIT) {
  console.log('\nDry run only. Run with --commit to import.');
  await prisma.$disconnect();
  process.exit(0);
}

// ---------------------------------------------------------------- import

async function uploadToCloudinary(fileId: string): Promise<string> {
  const data = await downloadFile(fileId);
  const result = await new Promise<{ public_id: string }>((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        { folder: 'chilljunction', public_id: randomUUID(), resource_type: 'image', overwrite: false },
        (error, uploaded) => (error || !uploaded ? reject(error) : resolve(uploaded))
      )
      .end(data);
  });
  return result.public_id;
}

const unusable = () => bcrypt.hash(randomBytes(32).toString('hex'), 12);
const userIdFor = new Map<string, string>(linkToExisting);
for (const u of await prisma.user.findMany({ where: { legacyId: { not: null } }, select: { id: true, legacyId: true } })) {
  userIdFor.set(u.legacyId!, u.id);
}

console.log('\nImporting users...');
for (const u of plannedUsers) {
  const imageId = u.imageFileId ? await uploadToCloudinary(u.imageFileId).catch(() => null) : null;
  try {
    const created = await prisma.user.create({
      data: {
        legacyId: u.legacyId,
        name: u.name,
        username: u.username,
        email: u.email,
        passwordHash: u.passwordHash ?? (await unusable()),
        imageId,
        imageUrl: imageId ? imageUrlFor(imageId) : null,
        bio: u.bio,
        createdAt: u.createdAt,
        updatedAt: u.updatedAt,
      },
    });
    userIdFor.set(u.legacyId, created.id);
  } catch (error) {
    if (imageId) await cloudinary.uploader.destroy(imageId).catch(() => {});
    throw error;
  }
}
for (const [dup, first] of sameEmailAs) {
  const id = userIdFor.get(first);
  if (id) userIdFor.set(dup, id);
}
console.log(`  ${plannedUsers.length} users`);

console.log('Importing posts and images...');
const postIdFor = new Map<string, string>();
for (const p of await prisma.post.findMany({ where: { legacyId: { not: null } }, select: { id: true, legacyId: true } })) {
  postIdFor.set(p.legacyId!, p.id);
}
let done = 0;
for (const p of postsToImport) {
  const imageId = await uploadToCloudinary(p.imageId);
  try {
    const created = await prisma.post.create({
      data: {
        legacyId: p.$id,
        userId: userIdFor.get(refId(p.user)!)!,
        caption: String(p.caption ?? '').slice(0, 2200),
        location: String(p.location ?? '').slice(0, 1000),
        tags: (Array.isArray(p.tags) ? p.tags : []).map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 30),
        imageId,
        imageUrl: imageUrlFor(imageId),
        createdAt: new Date(p.$createdAt),
        updatedAt: new Date(p.$updatedAt),
      },
    });
    postIdFor.set(p.$id, created.id);
  } catch (error) {
    await cloudinary.uploader.destroy(imageId).catch(() => {});
    throw error;
  }
  if (++done % 10 === 0) console.log(`  ${done}/${postsToImport.length}`);
}
console.log(`  ${postsToImport.length} posts`);

const likes = posts.flatMap((p) =>
  refIds(p.likes)
    .map((u) => ({ userId: userIdFor.get(u), postId: postIdFor.get(p.$id) }))
    .filter((l): l is { userId: string; postId: string } => !!l.userId && !!l.postId)
);
const likeCount = await prisma.like.createMany({ data: likes, skipDuplicates: true });
console.log(`  ${likeCount.count} likes`);

const saveRows = saves
  .map((s) => ({
    userId: userIdFor.get(refId(s.user) ?? ''),
    postId: postIdFor.get(refId(s.post) ?? ''),
    createdAt: new Date(s.$createdAt),
  }))
  .filter((s): s is { userId: string; postId: string; createdAt: Date } => !!s.userId && !!s.postId);
const saveCount = await prisma.save.createMany({ data: saveRows, skipDuplicates: true });
console.log(`  ${saveCount.count} saves`);

console.log('\nNow in the new database:', {
  users: await prisma.user.count(),
  posts: await prisma.post.count(),
  likes: await prisma.like.count(),
  saves: await prisma.save.count(),
});
await prisma.$disconnect();
