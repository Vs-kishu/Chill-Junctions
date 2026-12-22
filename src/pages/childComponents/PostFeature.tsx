import {
  useGetCurrentUser,
  useLikePost,
  useSavePost,
  useUnSavePost,
} from '@/lib/react-query/queriesAndMutations';
import { Models } from '@/types';
import { FcBookmark, FcLike, FcLikePlaceholder } from 'react-icons/fc';
import { FiBookmark } from 'react-icons/fi';
import Loader from './Loader';

type PostFeaturesProps = {
  post: Models.Document;
  userId: string;
  notShowLike?: boolean;
};

const PostFeature = ({ post, userId }: PostFeaturesProps) => {
  const { mutate: LikePost, isPending: isliking } = useLikePost();
  const { data: userData, isPending: isUserDataLoading } = useGetCurrentUser();
  const { mutate: savePost, isPending: isSaving } = useSavePost();

  const { mutate: unSavePost, isPending: isDeleting } = useUnSavePost();

  const hashLiked = post.likes.find(
    (user: Models.Document) => user.$id === userId
  );

  const hasSaved = userData?.save.find(
    (savepost: Models.Document) => savepost.post.$id === post.$id
  );
  const handlePostLike = (postId: string) => {
    LikePost({ postId, like: !hashLiked });
  };
  const handleSaveAndUnsavedPost = (postId: string) => {
    if (hasSaved) {
      unSavePost(postId);
    } else {
      savePost(postId);
    }
  };

  return (
    <div className="text-white  rounded-md py-2 px-5 flex-between text-3xl">
      <div className="flex items-center gap-2 cursor-pointer">
        {isliking ? (
          <Loader w={10} h={10} />
        ) : (
          <>
            {hashLiked ? (
              <FcLike onClick={() => handlePostLike(post.$id)} />
            ) : (
              <FcLikePlaceholder onClick={() => handlePostLike(post.$id)} />
            )}

            <span className="text-sm font-bold">{post.likes.length}</span>
          </>
        )}
      </div>
      <div className="flex items-center cursor-pointer">
        {isSaving || isDeleting || isUserDataLoading ? (
          <Loader w={10} h={10} />
        ) : (
          <>
            {post.user.$id !== userData?.$id && (
              <>
                {hasSaved ? (
                  <FcBookmark
                    onClick={() => handleSaveAndUnsavedPost(post.$id)}
                  />
                ) : (
                  <FiBookmark
                    onClick={() => handleSaveAndUnsavedPost(post.$id)}
                  />
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default PostFeature;
