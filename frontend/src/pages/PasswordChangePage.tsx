import React, { useState } from 'react';
import { Button } from '@/components/common/Button';
import { PasswordInput } from '@/components/common/PasswordInput';
import { LoadingIndicator } from '@/components/common/LoadingIndicator';
import { CheckCircle2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/features/auth';
import { formatApiError } from '@/services/http';

function validateNewPassword(password: string): string | null {
  if (password.length < 12 || password.length > 128) {
    return 'Password baru harus 12-128 karakter.';
  }
  if (!/[A-Za-z]/.test(password)) {
    return 'Password baru harus mengandung minimal satu huruf.';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password baru harus mengandung minimal satu angka.';
  }
  return null;
}

export const PasswordChangePage: React.FC = () => {
  const { changePassword } = useAuth();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const validationError = validateNewPassword(newPassword);
    if (validationError) {
      setError(validationError);
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Konfirmasi password baru tidak cocok.');
      return;
    }
    if (currentPassword === newPassword) {
      setError('Password baru harus berbeda dari password saat ini.');
      return;
    }

    setIsLoading(true);
    try {
      await changePassword({ currentPassword, newPassword, confirmNewPassword });
      setSuccess(true);
      setIsLoading(false);
    } catch (err) {
      setError(formatApiError(err, 'Gagal mengubah password.'));
      setIsLoading(false);
    }
  };

  if (success) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <div className="max-w-md mx-auto w-full p-6 sm:p-8 bg-white rounded-2xl border border-border-subtle shadow-lg text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500 mb-4" />
          <h3 className="text-2xl font-bold text-slate-900 mb-2">Password Berhasil Diubah</h3>
          <p className="text-slate-500 text-base">
            Sesi lain telah dikeluarkan. Silakan lanjutkan.
          </p>
          <Button
            className="mt-4 py-2 px-4"
            onClick={() => navigate('/', { replace: true })}
          >
            Lanjut ke Dashboard
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="max-w-md mx-auto w-full p-6 sm:p-8 bg-white rounded-2xl border border-border-subtle shadow-lg">
        <h2 className="text-2xl font-bold text-slate-900 mb-2">Ubah Password</h2>
        <p className="text-slate-500 text-base">Masukkan password saat ini dan password baru</p>

        <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
          <PasswordInput
            id="current-password"
            name="current-password"
            placeholder="Password saat ini"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            disabled={isLoading}
            autoComplete="current-password"
            required
          />

          <PasswordInput
            id="new-password"
            name="new-password"
            placeholder="Password baru (min. 12 karakter, huruf & angka)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            disabled={isLoading}
            autoComplete="new-password"
            required
          />

          <PasswordInput
            id="confirm-new-password"
            name="confirm-new-password"
            placeholder="Konfirmasi password baru"
            value={confirmNewPassword}
            onChange={(e) => setConfirmNewPassword(e.target.value)}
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
                <span>Mengubah password...</span>
              </span>
            ) : (
              'Simpan Perubahan'
            )}
          </Button>
        </form>
      </div>
    </div>
  );
};
