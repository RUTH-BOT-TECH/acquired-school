export type Role = 'super_admin' | 'principal' | 'teacher' | 'student';

export interface Me {
  id: number;
  role: Role;
  username: string;
  full_name: string;
  email?: string | null;
  phone?: string | null;
  staff_no?: string | null;
  must_change_password?: boolean;
  student_id?: number | null;
}

export class ApiError extends Error {
  status: number;
  problems?: { student_id: number; error: string }[];
  constructor(status: number, message: string, problems?: { student_id: number; error: string }[]) {
    super(message);
    this.status = status;
    this.problems = problems;
  }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
    headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    credentials: 'same-origin',
  });
  let data: any = null;
  try { data = await res.json(); } catch { /* not json */ }
  if (!res.ok || (data && data.ok === false)) {
    throw new ApiError(res.status, (data && data.error) || `Request failed (${res.status})`, data && data.problems);
  }
  return data as T;
}

export function fmtDate(d?: string | null) {
  if (!d) return '—';
  const dt = new Date(d.length <= 10 ? `${d}T00:00:00` : d);
  if (Number.isNaN(dt.getTime())) return d;
  return dt.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function termLabel(n?: number | null) {
  return n === 1 ? 'First Term' : n === 2 ? 'Second Term' : n === 3 ? 'Third Term' : '—';
}
