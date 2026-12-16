import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import { AppRoutes } from '@/routes';
import { AuthProvider } from '@/features/auth';
import { AppSettingsProvider, ThemeProvider } from '@/features/settings';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppSettingsProvider>
          <ThemeProvider>
            <AppRoutes />
          </ThemeProvider>
        </AppSettingsProvider>
      </AuthProvider>
    </BrowserRouter>
  );
};

export default App;
