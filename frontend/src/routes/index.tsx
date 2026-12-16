import { Navigate, Route, Routes } from 'react-router-dom'
import { AuthLayout } from '../app/layouts/AuthLayout'
import { MainLayout } from '../app/layouts/MainLayout'
import { RegisterPage } from '../features/auth/pages/RegisterPage'
import { LoginPage } from '../features/auth/pages/LoginPage'
import { HomePage } from '../features/home/pages/HomePage'
import { SwitchCareerPage } from '../features/profile/pages/SwitchCareerPage'
import { CurriculumPage } from '../features/curriculum/pages/CurriculumPage'
import { SimulationsPage } from '../features/simulations/SimulationsPage'
import { NotificationsPage } from '../features/notifications/pages/NotificationsPage'
import { PerformancePage } from '../features/performance/pages/PerformancePage'
import { ForumPage } from '../features/forum/pages/ForumPage'
import { ForumPostPage } from '../features/forum/pages/ForumPostPage'
import { CreatePostPage } from '../features/forum/pages/CreatePostPage'
import { MyPostsPage } from '../features/forum/pages/MyPostsPage'
import { ProtectedRoute } from './ProtectedRoute'

export function AppRoutes() {
  return <Routes>
    <Route element={<AuthLayout />}><Route path="/registro" element={<RegisterPage />} /><Route path="/acceso" element={<LoginPage />} /></Route>
    <Route element={<ProtectedRoute />}><Route element={<MainLayout />}>
      <Route path="/inicio" element={<HomePage />} /><Route path="/mi-carrera" element={<CurriculumPage />} /><Route path="/perfil/carreras" element={<SwitchCareerPage />} />
      <Route path="/perfil/mis-publicaciones" element={<MyPostsPage />} />
      <Route path="/mi-carrera/simulaciones" element={<SimulationsPage />} />
      <Route path="/mi-carrera/trayectoria" element={<PerformancePage />} />
      <Route path="/notificaciones" element={<NotificationsPage />} />
      <Route path="/foro" element={<ForumPage />} /><Route path="/foro/crear" element={<CreatePostPage />} /><Route path="/foro/:id" element={<ForumPostPage />} />
    </Route></Route>
    <Route path="*" element={<Navigate to="/acceso" replace />} />
  </Routes>
}
