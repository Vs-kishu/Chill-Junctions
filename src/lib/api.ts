import { INewPost, INewUser, IUpdatePost, IUpdateUser, Models } from '@/types';

/**
 * Every call to the backend (server/). Functions throw ApiError on failure, so
 * React Query's isError / onError and the callers' try/catch see real errors.
 */

const BASE_URL = (import.meta.env.VITE_API_URL ?? '/api').replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

/** The message to show a user for any thrown value. */
export function errorMessage(error: unknown, fallback = 'Something went wrong. Please try again.') {
  return error instanceof ApiError ? error.message : fallback;
}

async function request<T = Models.Document>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    // The session is an httpOnly cookie, so it has to be sent explicitly.
    res = await fetch(BASE_URL + path, { credentials: 'include', ...init });
  } catch {
    throw new ApiError(0, 'Could not reach the server. Check your connection.');
  }
  if (res.status === 204) return undefined as T;

  // Vercel answers this itself, without JSON, before the request reaches the API.
  if (res.status === 413) throw new ApiError(413, 'Image is too large (max 4 MB).');

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(res.status, data?.message ?? 'Something went wrong. Please try again.');
  }
  return data as T;
}

function json(method: string, body?: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  };
}

function form(method: string, fields: Record<string, string | undefined>, file?: File): RequestInit {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) body.append(key, value);
  }
  if (file) body.append('file', file);
  return { method, body };
}

// ============================================================
// AUTH
// ============================================================

export function userSignUp(user: INewUser) {
  return request('/auth/signup', json('POST', user));
}

export function userSignIn(user: { email: string; password: string }) {
  return request('/auth/signin', json('POST', user));
}

export function guestSignIn() {
  return request('/auth/guest', json('POST'));
}

export function signOut() {
  return request<void>('/auth/signout', json('POST'));
}

/** The signed-in user with their `liked` posts and `save` records. Throws 401 when signed out. */
export function getCurrentUser() {
  return request('/auth/me');
}

// ============================================================
// USERS
// ============================================================

export function fetchUsers(limit?: number) {
  return request<Models.DocumentList>(`/users${limit ? `?limit=${limit}` : ''}`);
}

export function getUserById(userId: string) {
  return request(`/users/${userId}`);
}

export function fetchUserPosts(userId: string) {
  return request<Models.DocumentList>(`/users/${userId}/posts`);
}

export function getSavedPosts() {
  return request<Models.DocumentList>('/users/me/saved');
}

export function updateUser(user: IUpdateUser) {
  return request(
    `/users/${user.userId}`,
    form('PATCH', { name: user.name, bio: user.bio }, user.file[0])
  );
}

// ============================================================
// POSTS
// ============================================================

export function createPost(post: INewPost) {
  return request(
    '/posts',
    form('POST', { caption: post.caption, location: post.location, tags: post.tags }, post.file[0])
  );
}

export function editPost(post: IUpdatePost) {
  return request(
    `/posts/${post.postId}`,
    form('PATCH', { caption: post.caption, location: post.location, tags: post.tags }, post.file[0])
  );
}

export function deletePost(postId: string) {
  return request<void>(`/posts/${postId}`, { method: 'DELETE' });
}

export function getRecentPosts() {
  return request<Models.DocumentList>('/posts/recent');
}

/** One page of the Explore feed. `pageParam` is the id of the last post already shown. */
export function getInfinitePost({ pageParam }: { pageParam?: string }) {
  return request<Models.DocumentList>(
    `/posts${pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : ''}`
  );
}

export function getSearchPost(searchTerm: string) {
  return request<Models.DocumentList>(`/posts/search?q=${encodeURIComponent(searchTerm)}`);
}

export function getPostById(postId: string) {
  return request(`/posts/${postId}`);
}

/** Likes (`like: true`) or unlikes the post for the signed-in user. Returns the updated post. */
export function likePost(postId: string, like: boolean) {
  return request(`/posts/${postId}/like`, { method: like ? 'PUT' : 'DELETE' });
}

export function savePost(postId: string) {
  return request(`/posts/${postId}/save`, { method: 'PUT' });
}

export function unSavePost(postId: string) {
  return request<void>(`/posts/${postId}/save`, { method: 'DELETE' });
}
