import React, { useState } from 'react';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/common/Input';
import { PasswordInput } from '@/components/common/PasswordInput';
import { LoadingIndicator } from '@/components/common/LoadingIndicator';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth, useFromPath } from '@/features/auth';
import { formatApiError } from '@/services/http';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const from = useFromPath('/');

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    try {
      await login({ username, password, rememberMe });
      navigate(from, { replace: true });
    } catch (err) {
      setError(formatApiError(err, 'Login gagal. Silakan coba lagi.'));
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="max-w-md mx-auto w-full p-6 sm:p-8 bg-white rounded-2xl border border-border-subtle shadow-lg">
        <h2 className="text-2xl font-extrabold text-slate-900 mb-2">Selamat Datang di Humans</h2>
        <p className="text-slate-500 text-base">Masuk untuk melanjutkan</p>

        <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
          <Input
            id="username"
            name="username"
            type="text"
            placeholder="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            disabled={isLoading}
            autoComplete="username"
            required
            className="w-full"
          />

          <PasswordInput
            id="password"
            name="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={isLoading}
            autoComplete="current-password"
            required
          />

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="remember-me"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              disabled={isLoading}
              className="rounded border border-slate-300 py-1 px-2 cursor-pointer"
            />
            <label htmlFor="remember-me" className="text-sm text-slate-500 cursor-pointer">
              Ingat Saya
            </label>
          </div>

          {error && (
            <div
              role="alert"
              className="bg-red-100 border-l-4 border-red-500 text-red-700 p-3 rounded-md"
            >
              {error}
            </div>
          )}

          <Button
            type="submit"
            disabled={isLoading}
            className="w-full py-2.5 px-4"
          >
            {isLoading ? (
              <span className="flex items-center justify-center space-x-2">
                <LoadingIndicator className="h-4 w-4" />
                <span>Sedang memproses...</span>
              </span>
            ) : (
              'Masuk'
            )}
          </Button>

          <div className="text-center mt-4 text-sm">
            <span className="text-slate-500">
              Belum punya akun?{' '}
              <Link
                to="/register"
                className="text-champagneGold font-medium underline underline-offset-2 hover:text-champagneGold/90 transition-colors"
              >
                Daftar sekarang
              </Link>
            </span>
          </div>
        </form>
      </div>
    </div>
  );
};
