import type { Prisma, User } from '@prisma/client';
import { env } from './env.js';

/**
 * The frontend was written against Appwrite documents ($id, $createdAt,
 * { documents: [...] }, nested relations). Responses keep that shape so the
 * pages and hooks did not have to change when the backend did.
 */

export const postInclude = {
  user: true,
  likes: { select: { userId: true } },
} satisfies Prisma.PostInclude;

export type PostWithRelations = Prisma.PostGetPayload<{ include: typeof postInclude }>;

export function initialsAvatarPath(name: string) {
  return `/api/avatars/initials?name=${encodeURIComponent(name)}`;
}

function assetUrl(path: string) {
  return /^https?:\/\//.test(path) ? path : env.publicUrl + path;
}

export function userDoc(user: User, opts: { withEmail?: boolean } = {}) {
  return {
    $id: user.id,
    $createdAt: user.createdAt.toISOString(),
    $updatedAt: user.updatedAt.toISOString(),
    name: user.name,
    username: user.username,
    imageUrl: assetUrl(user.imageUrl ?? initialsAvatarPath(user.name)),
    imageId: user.imageId,
    bio: user.bio,
    // Email is only ever sent to the account's owner.
    ...(opts.withEmail ? { email: user.email } : {}),
  };
}

export function postDoc(post: PostWithRelations) {
  return {
    $id: post.id,
    $createdAt: post.createdAt.toISOString(),
    $updatedAt: post.updatedAt.toISOString(),
    caption: post.caption,
    imageUrl: assetUrl(post.imageUrl),
    imageId: post.imageId,
    location: post.location,
    tags: post.tags,
    user: userDoc(post.user),
    likes: post.likes.map((like) => ({ $id: like.userId })),
  };
}

export function listDoc<T>(documents: T[]) {
  return { total: documents.length, documents };
}
