import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { SessionService } from '../core/auth/session.service';

@Component({
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="shell">
      <aside>
        <div class="brand">sahayi. <span>ADMIN</span></div>
        <nav aria-label="Admin navigation">
          <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">Overview</a>
          <a routerLink="/categories" routerLinkActive="active">Categories</a>
          <a routerLink="/administration" routerLinkActive="active">API dependencies</a>
        </nav>
      </aside>
      <div class="workspace">
        <header>
          <div>
            <strong>{{ session.profile()?.fullName }}</strong>
            <small>{{ session.profile()?.email }}</small>
          </div>
          <button type="button" (click)="logout()">Sign out</button>
        </header>
        <main>
          <router-outlet />
        </main>
      </div>
    </div>
  `,
  styles: `
    .shell { min-height:100vh; display:grid; grid-template-columns:240px minmax(0,1fr); }
    aside { background:#111827; color:white; padding:24px 18px; }
    .brand { font-size:22px; font-weight:850; letter-spacing:-.04em; }
    .brand span { display:block; margin-top:6px; color:#a5b4fc; font-size:10px; letter-spacing:.16em; }
    nav { display:grid; gap:6px; margin-top:36px; }
    nav a { color:#cbd5e1; text-decoration:none; padding:11px 12px; border-radius:8px; }
    nav a.active { background:#4f46e5; color:white; }
    .workspace { min-width:0; }
    header { height:72px; display:flex; align-items:center; justify-content:space-between; padding:0 28px; background:white; border-bottom:1px solid #e2e8f0; }
    header div { display:grid; }
    header small { margin-top:2px; color:#64748b; }
    header button { border:1px solid #cbd5e1; background:white; border-radius:8px; padding:9px 12px; }
    main { padding:28px; }
    @media (max-width:760px) { .shell { grid-template-columns:1fr; } aside { padding:16px; } nav { grid-template-columns:repeat(3,minmax(0,1fr)); margin-top:16px; } nav a { text-align:center; } header { padding:0 16px; } main { padding:16px; } }
  `,
})
export class AdminShellComponent {
  readonly session = inject(SessionService);
  private readonly router = inject(Router);

  async logout(): Promise<void> {
    await this.session.logout();
    await this.router.navigate(['/login']);
  }
}
