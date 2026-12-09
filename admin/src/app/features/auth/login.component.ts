import { Component, inject, signal } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { SessionService } from '../../core/auth/session.service';

@Component({
  standalone: true,
  imports: [ReactiveFormsModule],
  template: `
    <main class="login-page">
      <section class="login-card" aria-labelledby="login-title">
        <div class="brand">sahayi.</div>
        <p class="eyebrow">ADMINISTRATION</p>
        <h1 id="login-title">Sign in</h1>
        <p class="subtitle">Access is restricted to accounts provisioned with the Administrator role.</p>

        @if (sessionExpired()) {
          <div class="alert alert-warning" role="status">Your session expired. Sign in again.</div>
        }
        @if (error()) {
          <div class="alert" role="alert">{{ error() }}</div>
        }

        <form [formGroup]="form" (ngSubmit)="submit()">
          <label>
            Email or mobile number
            <input
              type="text"
              formControlName="identifier"
              autocomplete="username"
              [attr.aria-invalid]="form.controls.identifier.invalid && form.controls.identifier.touched"
            />
          </label>
          <label>
            Password
            <input
              type="password"
              formControlName="password"
              autocomplete="current-password"
              [attr.aria-invalid]="form.controls.password.invalid && form.controls.password.touched"
            />
          </label>
          <button type="submit" [disabled]="busy() || form.invalid">
            {{ busy() ? 'Signing in…' : 'Sign in' }}
          </button>
        </form>
      </section>
    </main>
  `,
  styles: `
    .login-page { min-height: 100vh; display:grid; place-items:center; padding:24px; background:linear-gradient(135deg,#eef2ff,#f8fafc); }
    .login-card { width:min(440px,100%); padding:32px; border:1px solid #e2e8f0; border-radius:18px; background:white; box-shadow:0 18px 48px rgba(30,41,59,.10); }
    .brand { font-size:24px; font-weight:800; letter-spacing:-.04em; }
    .eyebrow { margin:28px 0 6px; color:#6366f1; font-size:12px; font-weight:800; letter-spacing:.12em; }
    h1 { margin:0 0 8px; font-size:32px; }
    .subtitle { margin:0 0 24px; color:#64748b; line-height:1.5; }
    form { display:grid; gap:16px; }
    label { display:grid; gap:8px; font-size:14px; font-weight:700; }
    input { height:46px; border:1px solid #cbd5e1; border-radius:9px; padding:0 12px; }
    input:focus { outline:3px solid #c7d2fe; border-color:#6366f1; }
    button { height:46px; border:0; border-radius:9px; background:#4f46e5; color:white; font-weight:800; }
    button:disabled { opacity:.55; cursor:not-allowed; }
    .alert { margin-bottom:16px; padding:12px; border-radius:8px; background:#fff1f2; color:#9f1239; border:1px solid #fecdd3; }
    .alert-warning { background:#fffbeb; color:#92400e; border-color:#fde68a; }
  `,
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly busy = signal(false);
  readonly error = signal('');
  readonly sessionExpired = signal(this.route.snapshot.queryParamMap.get('reason') === 'expired');

  readonly form = this.fb.nonNullable.group({
    identifier: ['', [Validators.required]],
    password: ['', [Validators.required]],
  });

  async submit(): Promise<void> {
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.session.login(
        this.form.controls.identifier.value.trim(),
        this.form.controls.password.value,
      );
      await this.router.navigate(['/']);
    } catch (error) {
      if (error instanceof HttpErrorResponse) {
        this.error.set(
          typeof error.error?.error === 'string'
            ? error.error.error
            : 'Sign-in failed. Check the credentials and try again.',
        );
      } else {
        this.error.set(error instanceof Error ? error.message : 'Sign-in failed.');
      }
    } finally {
      this.busy.set(false);
    }
  }
}
