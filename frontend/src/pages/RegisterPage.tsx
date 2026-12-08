import React, { useState } from 'react';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/common/Input';
import { PasswordInput } from '@/components/common/PasswordInput';
import { LoadingIndicator } from '@/components/common/LoadingIndicator';
import { CheckCircle2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/features/auth';
import { formatApiError } from '@/services/http';

const USERNAME_PATTERN = /^[a-zA-Z0-9._-]+$/;

function validateUsername(username: string): string | null {
  if (username.length < 3 || username.length > 32) {
    return 'Username harus 3-32 karakter.';
  }
  if (!USERNAME_PATTERN.test(username)) {
    return 'Username hanya boleh berisi huruf, angka, titik, underscore, dan strip.';
  }
  return null;
}

function validatePassword(password: string): string | null {
  if (password.length < 12 || password.length > 128) {
    return 'Password harus 12-128 karakter.';
  }
  if (!/[A-Za-z]/.test(password)) {
    return 'Password harus mengandung minimal satu huruf.';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password harus mengandung minimal satu angka.';
  }
  return null;
}

export const RegisterPage: React.FC = () => {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const usernameError = validateUsername(username);
    if (usernameError) {
      setError(usernameError);
      return;
    }
    const passwordError = validatePassword(password);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    if (password !== confirmPassword) {
      setError('Konfirmasi password tidak cocok.');
      return;
    }

    setIsLoading(true);
    try {
      await register({ username, password, confirmPassword });
      setSuccess(true);
      navigate('/login', { replace: true });
    } catch (err) {
      setError(formatApiError(err, 'Registrasi gagal. Silakan coba lagi.'));
      setIsLoading(false);
    }
  };

  if (success) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <div className="max-w-md mx-auto w-full p-6 sm:p-8 bg-white rounded-2xl border border-border-subtle shadow-lg text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500 mb-4" />
          <h3 className="text-2xl font-bold text-slate-900 mb-2">Registrasi Berhasil</h3>
          <p className="text-slate-500 text-base">Akun Anda berhasil dibuat</p>
          <Link to="/login" className="mt-4 inline-block py-2 px-4 text-champagneGold font-medium underline underline-offset-2">
            Login sekarang
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="max-w-md mx-auto w-full p-6 sm:p-8 bg-white rounded-2xl border border-border-subtle shadow-lg">
        <h2 className="text-2xl font-extrabold text-slate-900 mb-2">Daftar Akun Baru</h2>
        <p className="text-slate-500 text-base">Buat akun gratis untuk mengakses fitur Humans</p>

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
            placeholder="Password (min. 12 karakter, huruf & angka)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={isLoading}
            autoComplete="new-password"
            required
          />

          <PasswordInput
            id="confirm-password"
            name="confirm-password"
            placeholder="Konfirmasi Password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            disabled={isLoading}
            autoComplete="new-password"
            required
          />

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
                <span>Membuat akun...</span>
              </span>
            ) : (
              'Buat Akun'
            )}
          </Button>

          <div className="text-center mt-4 text-sm">
            <span className="text-slate-500">
              Sudah punya akun?{' '}
              <Link
                to="/login"
                className="text-champagneGold font-medium underline underline-offset-2 hover:text-champagneGold/90 transition-colors"
              >
                Masuk
              </Link>
            </span>
          </div>
        </form>
      </div>
    </div>
  );
};
