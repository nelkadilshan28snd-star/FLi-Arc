import { useState } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';

export default function SuperUserConsole({ users, onResetPassword, darkMode }) {
  const [userId, setUserId] = useState(users[0]?.id || '');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const surfaceClass = darkMode
    ? 'border-slate-700 bg-slate-900 text-slate-100'
    : 'border-slate-200 bg-white text-slate-800';

  const handleSubmit = async event => {
    event.preventDefault();
    setMessage('');
    setError('');
    setIsSubmitting(true);
    try {
      await onResetPassword(userId, temporaryPassword);
      setTemporaryPassword('');
      setMessage('Password reset. The employee must choose a new password at their next sign-in.');
    } catch (resetError) {
      setError(resetError.message || 'Password reset failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className={`mx-auto max-w-4xl rounded-3xl border p-5 shadow-sm sm:p-7 ${surfaceClass}`}>
      <div className="mb-6 flex items-start gap-3">
        <div className="rounded-2xl bg-blue-100 p-3 text-blue-900 dark:bg-blue-950 dark:text-blue-200">
          <ShieldCheck className="h-6 w-6" aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-xl font-black">Super User Administration</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Reset an employee account password. Their existing sessions will be revoked and they must change the temporary password after signing in.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-bold">
          Employee account
          <select
            required
            value={userId}
            onChange={event => setUserId(event.target.value)}
            className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
          >
            {users.map(user => (
              <option key={user.id} value={user.id}>
                {user.name} ({user.empCode})
              </option>
            ))}
          </select>
        </label>

        <label className="grid gap-1.5 text-sm font-bold">
          Temporary password
          <input
            required
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            value={temporaryPassword}
            onChange={event => setTemporaryPassword(event.target.value)}
            className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
            placeholder="8–128 characters"
          />
        </label>

        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={isSubmitting || !userId}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0D2B5B] px-4 py-2 text-sm font-black text-amber-300 transition hover:bg-[#153E82] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            {isSubmitting ? 'Resetting…' : 'Reset employee password'}
          </button>
        </div>
      </form>

      {message && (
        <p role="status" className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200">
          {error}
        </p>
      )}
    </section>
  );
}
