import { Component, inject, OnInit, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import { SessionService } from '../../core/auth/session.service';

@Component({
  standalone: true,
  template: `
    <section>
      <div class="heading">
        <div>
          <p>ADMIN OVERVIEW</p>
          <h1>Platform status</h1>
        </div>
      </div>

      @if (loading()) {
        <div class="panel">Loading available platform data…</div>
      } @else {
        @if (error()) {
          <div class="error" role="alert">{{ error() }}</div>
        }
        <div class="cards">
          <article>
            <span>Active categories</span>
            <strong>{{ categoryCount() }}</strong>
            <small>Read through the public category API</small>
          </article>
          <article>
            <span>API health</span>
            <strong>{{ healthStatus() || 'Unavailable' }}</strong>
            <small>Database and PostGIS readiness</small>
          </article>
          <article class="wide">
            <span>Administrator metrics</span>
            <strong>Not available</strong>
            <small>The backend has no aggregate dashboard or cross-platform administrative listing API.</small>
          </article>
        </div>
      }
    </section>
  `,
  styles: `
    .heading { display:flex; justify-content:space-between; align-items:end; margin-bottom:20px; }
    .heading p { margin:0 0 5px; color:#6366f1; font-size:12px; font-weight:800; letter-spacing:.12em; }
    h1 { margin:0; }
    .cards { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:14px; }
    article { min-height:150px; display:grid; align-content:center; gap:8px; padding:20px; background:white; border:1px solid #e2e8f0; border-radius:12px; }
    article span { color:#64748b; font-size:13px; }
    article strong { font-size:28px; }
    article small { color:#64748b; line-height:1.45; }
    article.wide { grid-column:span 2; }
    .panel,.error { padding:16px; border-radius:10px; background:white; border:1px solid #e2e8f0; }
    .error { margin-bottom:14px; background:#fff1f2; color:#9f1239; border-color:#fecdd3; }
    @media (max-width:760px) { .cards { grid-template-columns:1fr; } article.wide { grid-column:auto; } }
  `,
})
export class DashboardComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly session = inject(SessionService);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly categoryCount = signal(0);
  readonly healthStatus = signal('');

  async ngOnInit(): Promise<void> {
    await Promise.all([
      this.loadCategories(),
      this.loadHealth(),
    ]);
    this.loading.set(false);
  }

  private async loadCategories(): Promise<void> {
    try {
      const response = await firstValueFrom(this.api.categories());
      this.categoryCount.set(response.categories.length);
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Categories could not be loaded.');
    }
  }

  private async loadHealth(): Promise<void> {
    try {
      const response = await firstValueFrom(this.api.health());
      this.healthStatus.set(response.status);
    } catch {
      this.healthStatus.set('Unavailable');
    }
  }
}
