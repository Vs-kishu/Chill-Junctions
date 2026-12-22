import { INewPost, INewUser, IUpdatePost, IUpdateUser, Models } from '@/types';
import {
  QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  createPost,
  deletePost,
  editPost,
  fetchUserPosts,
  fetchUsers,
  getCurrentUser,
  getInfinitePost,
  getPostById,
  getRecentPosts,
  getSavedPosts,
  getSearchPost,
  getUserById,
  guestSignIn,
  likePost,
  savePost,
  signOut,
  unSavePost,
  updateUser,
  userSignIn,
  userSignUp,
} from '../api';
import { QUERY_KEYS } from './queryKeys';

/** Every cached list or view that shows posts. Refetched whenever a post changes. */
function invalidatePosts(queryClient: QueryClient) {
  for (const key of [
    QUERY_KEYS.GET_RECENT_POSTS,
    QUERY_KEYS.GET_INFINITE_POST,
    QUERY_KEYS.GET_POST_BY_ID,
    QUERY_KEYS.GET_USER_POSTS,
    QUERY_KEYS.GET_USER_BY_ID,
    QUERY_KEYS.GET_SAVED_POSTS,
    QUERY_KEYS.SEARCH_POSTS,
    QUERY_KEYS.GET_CURRENT_USER,
  ]) {
    queryClient.invalidateQueries({ queryKey: [key] });
  }
}

// ============================================================
// AUTH
// ============================================================

export const useCreateUserAccount = () => {
  return useMutation({
    mutationFn: (user: INewUser) => userSignUp(user),
  });
};

export const useSignInAccount = () => {
  return useMutation({
    mutationFn: (user: { email: string; password: string }) => userSignIn(user),
  });
};

export const useGuestSignIn = () => {
  return useMutation({ mutationFn: guestSignIn });
};

export const useSignOutAccount = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: signOut,
    // Nothing cached for this user may be shown to the next one who signs in.
    onSuccess: () => queryClient.clear(),
  });
};

// ============================================================
// USERS
// ============================================================

export const useGetCurrentUser = () => {
  return useQuery({
    queryKey: [QUERY_KEYS.GET_CURRENT_USER],
    queryFn: getCurrentUser,
  });
};

export const useGetUserById = (userId?: string) => {
  return useQuery({
    queryKey: [QUERY_KEYS.GET_USER_BY_ID, userId],
    queryFn: () => getUserById(userId as string),
    enabled: !!userId,
  });
};

export const useFetchUsers = (limit?: number) => {
  return useQuery({
    queryKey: [QUERY_KEYS.GET_USERS, limit],
    queryFn: () => fetchUsers(limit),
  });
};

export const useGetUserPosts = (userId: string) => {
  return useQuery({
    queryKey: [QUERY_KEYS.GET_USER_POSTS, userId],
    queryFn: () => fetchUserPosts(userId),
    enabled: !!userId,
  });
};

export const useGetSavedPosts = () => {
  return useQuery({
    queryKey: [QUERY_KEYS.GET_SAVED_POSTS],
    queryFn: getSavedPosts,
  });
};

export const useUpdateUser = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (user: IUpdateUser) => updateUser(user),
    // The author's name and photo appear on every post card.
    onSuccess: () => invalidatePosts(queryClient),
  });
};

// ============================================================
// POSTS
// ============================================================

export const useGetRecentPosts = () => {
  return useQuery({
    queryKey: [QUERY_KEYS.GET_RECENT_POSTS],
    queryFn: getRecentPosts,
  });
};

export const useGetPostById = (postId?: string) => {
  return useQuery({
    queryKey: [QUERY_KEYS.GET_POST_BY_ID, postId],
    queryFn: () => getPostById(postId as string),
    enabled: !!postId,
  });
};

export const useGetPosts = () => {
  return useInfiniteQuery({
    queryKey: [QUERY_KEYS.GET_INFINITE_POST],
    queryFn: ({ pageParam }) => getInfinitePost({ pageParam }),
    initialPageParam: undefined as string | undefined,
    // The id of the last post is the cursor; an empty page means the feed has ended.
    getNextPageParam: (lastPage: Models.DocumentList) =>
      lastPage.documents[lastPage.documents.length - 1]?.$id,
  });
};

export const useSearchPosts = (searchTerm: string) => {
  return useQuery({
    queryKey: [QUERY_KEYS.SEARCH_POSTS, searchTerm],
    queryFn: () => getSearchPost(searchTerm),
    enabled: !!searchTerm,
  });
};

export const useCreatePost = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (post: INewPost) => createPost(post),
    onSuccess: () => invalidatePosts(queryClient),
  });
};

export const useEditPost = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (post: IUpdatePost) => editPost(post),
    onSuccess: () => invalidatePosts(queryClient),
  });
};

export const useDeletePost = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (postId: string) => deletePost(postId),
    onSuccess: () => invalidatePosts(queryClient),
  });
};

export const useLikePost = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ postId, like }: { postId: string; like: boolean }) => likePost(postId, like),
    onSuccess: () => invalidatePosts(queryClient),
  });
};

export const useSavePost = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (postId: string) => savePost(postId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.GET_CURRENT_USER] });
      queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.GET_SAVED_POSTS] });
    },
  });
};

export const useUnSavePost = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (postId: string) => unSavePost(postId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.GET_CURRENT_USER] });
      queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.GET_SAVED_POSTS] });
    },
  });
};
