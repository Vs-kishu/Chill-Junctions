import { useGetSavedPosts } from '@/lib/react-query/queriesAndMutations';
import { useLocation } from 'react-router-dom';
import GridPosts from '../childComponents/GridPosts';
import Loader from '../childComponents/Loader';
import ServerErrorPage from './ServerErrorPage';

const Saved = () => {
  const { pathname } = useLocation();
  const { data: savedPosts, isError } = useGetSavedPosts();

  if (isError) return <ServerErrorPage />;
  if (!savedPosts) return <Loader w={50} h={50} />;

  return (
    <div className="flex flex-col mx-auto gap-5">
      {pathname === '/saved' && (
        <h2 className="h3-bold md:h2-bold text-left w-full">Saved Posts</h2>
      )}

      {savedPosts.documents.length === 0 && (
        <p className="text-light-4">No saved posts</p>
      )}

      <GridPosts explorePosts={savedPosts.documents} showPostFeature={false} />
    </div>
  );
};

export default Saved;
