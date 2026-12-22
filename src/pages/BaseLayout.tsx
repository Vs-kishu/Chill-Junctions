import { useUserContext } from '@/context/AuthContext';
import { Navigate, Outlet } from 'react-router-dom';
import Loader from './childComponents/Loader';
import Footer from './components/Footer';
import Header from './components/Header';
import LeftBar from './components/LeftBar';

const BaseLayout = () => {
  const { isAuthenticated, isLoading } = useUserContext();

  // Private pages wait for the session check instead of flashing and then redirecting.
  if (!isAuthenticated) {
    return isLoading ? (
      <div className="flex-center h-screen">
        <Loader w={70} h={70} />
      </div>
    ) : (
      <Navigate to="/sign-in" replace />
    );
  }

  return (
    <div className="w-full md:flex">
      <Header />
      <LeftBar />
      <section className="flex flex-1 h-[100vh]">
        <Outlet />
      </section>
      <Footer />
    </div>
  );
};

export default BaseLayout;
