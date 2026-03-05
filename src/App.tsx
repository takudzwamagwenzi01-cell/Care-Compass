import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import AppLayout from "@/components/AppLayout";
import LoginPage from "@/pages/LoginPage";
import ForgotPassword from "@/pages/ForgotPassword";
import ResetPassword from "@/pages/ResetPassword";
import Dashboard from "@/pages/Dashboard";
import NurseDashboard from "@/pages/NurseDashboard";
import PatientManagement from "@/pages/PatientManagement";
import NurseManagement from "@/pages/NurseManagement";
import RatioCalculation from "@/pages/RatioCalculation";
import CodeBlueManagement from "@/pages/CodeBlueManagement";
import AlertsNotifications from "@/pages/AlertsNotifications";
import PatientFeedback from "@/pages/PatientFeedback";
import ReportsAnalytics from "@/pages/ReportsAnalytics";
import AdminSettings from "@/pages/AdminSettings";
import AuditLog from "@/pages/AuditLog";
import EMRImport from "@/pages/EMRImport";
import DataAuditLog from "@/pages/DataAuditLog";
import NotFound from "@/pages/NotFound";
import AlertSoundProvider from "@/components/AlertSoundProvider";

const queryClient = new QueryClient();

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <span className="animate-spin w-8 h-8 border-4 border-primary/30 border-t-primary rounded-full" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <AppLayout>{children}</AppLayout>;
}

function RoleProtectedRoute({ children, allowedRoles }: { children: React.ReactNode; allowedRoles: string[] }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <span className="animate-spin w-8 h-8 border-4 border-primary/30 border-t-primary rounded-full" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (!allowedRoles.includes(user.role)) return <Navigate to="/dashboard" replace />;
  return <AppLayout>{children}</AppLayout>;
}

function AppRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <span className="animate-spin w-8 h-8 border-4 border-primary/30 border-t-primary rounded-full" />
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/dashboard" replace /> : <LoginPage />} />
      <Route path="/forgot-password" element={user ? <Navigate to="/dashboard" replace /> : <ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/" element={<Navigate to={user ? "/dashboard" : "/login"} replace />} />
      <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
      <Route path="/nurse-dashboard" element={<RoleProtectedRoute allowedRoles={["nurse", "doctor"]}><NurseDashboard /></RoleProtectedRoute>} />
      <Route path="/patients" element={<ProtectedRoute><PatientManagement /></ProtectedRoute>} />
      <Route path="/nurses" element={<ProtectedRoute><NurseManagement /></ProtectedRoute>} />
      <Route path="/ratios" element={<ProtectedRoute><RatioCalculation /></ProtectedRoute>} />
      <Route path="/code-blue" element={<ProtectedRoute><CodeBlueManagement /></ProtectedRoute>} />
      <Route path="/alerts" element={<RoleProtectedRoute allowedRoles={["nurse"]}><AlertsNotifications /></RoleProtectedRoute>} />
      <Route path="/feedback" element={<ProtectedRoute><PatientFeedback /></ProtectedRoute>} />
      <Route path="/reports" element={<ProtectedRoute><ReportsAnalytics /></ProtectedRoute>} />
      <Route path="/admin" element={<ProtectedRoute><AdminSettings /></ProtectedRoute>} />
       <Route path="/audit" element={<ProtectedRoute><AuditLog /></ProtectedRoute>} />
       <Route path="/emr-import" element={<ProtectedRoute><EMRImport /></ProtectedRoute>} />
       <Route path="/data-audit" element={<ProtectedRoute><DataAuditLog /></ProtectedRoute>} />
       <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <AuthProvider>
        <BrowserRouter>
          <AlertSoundProvider />
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
