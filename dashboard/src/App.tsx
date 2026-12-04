import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './lib/auth';
import Layout from './components/Layout';
import { Loading } from './components/ui';
import Login from './pages/Login';
import Signup from './pages/Signup';
import Invitation from './pages/Invitation';
import Overview from './pages/Overview';
import Events from './pages/Events';
import EventForm from './pages/EventForm';
import EventDetail from './pages/EventDetail';
import Evaluation from './pages/Evaluation';
import Reviews from './pages/Reviews';
import ReviewForm from './pages/ReviewForm';
import Submissions from './pages/Submissions';
import SubmissionDetail from './pages/SubmissionDetail';
import SubmitPaper from './pages/SubmitPaper';
import MyRegistrations from './pages/MyRegistrations';
const CheckIn = lazy(() => import('./pages/CheckIn'));
import Directory from './pages/Directory';
import Notifications from './pages/Notifications';

function Protected() {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <Loading />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return <Layout />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/invitation/:token" element={<Invitation />} />
      <Route element={<Protected />}>
        <Route index element={<Overview />} />
        <Route path="events" element={<Events />} />
        <Route path="events/new" element={<EventForm />} />
        <Route path="events/:id/edit" element={<EventForm />} />
        <Route path="events/:id" element={<EventDetail />} />
        <Route path="events/:id/evaluation" element={<Evaluation />} />
        <Route path="reviews" element={<Reviews />} />
        <Route path="reviews/:id" element={<ReviewForm />} />
        <Route path="submissions" element={<Submissions />} />
        <Route path="submissions/:id" element={<SubmissionDetail />} />
        <Route path="submit/:eventId" element={<SubmitPaper />} />
        <Route path="registrations" element={<MyRegistrations />} />
        <Route path="checkin" element={<Suspense fallback={<Loading />}><CheckIn /></Suspense>} />
        <Route path="directory" element={<Directory />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
