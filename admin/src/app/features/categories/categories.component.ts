import { Component, inject, OnInit, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService, Category } from '../../core/services/api.service';

@Component({
  standalone: true,
  template: `
    <section>
      <div class="heading">
        <div>
          <p>READ-ONLY REFERENCE DATA</p>
          <h1>Job categories</h1>
        </div>
        <span>{{ categories().length }} categories</span>
      </div>

      @if (loading()) {
        <div class="panel">Loading categories…</div>
      } @else if (error()) {
        <div class="error" role="alert">{{ error() }}</div>
      } @else if (categories().length === 0) {
        <div class="panel">No categories are currently available.</div>
      } @else {
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Name</th><th>Category ID / slug</th></tr>
            </thead>
            <tbody>
              @for (category of categories(); track category.id) {
                <tr><td>{{ category.name }}</td><td><code>{{ category.id }}</code></td></tr>
              }
            </tbody>
          </table>
        </div>
      }

      <p class="notice">
        Create, edit, activate and deactivate operations are unavailable. The backend
        exposes category reads only.
      </p>
    </section>
  `,
  styles: `
    .heading { display:flex; justify-content:space-between; align-items:end; margin-bottom:20px; }
    .heading p { margin:0 0 5px; color:#6366f1; font-size:12px; font-weight:800; letter-spacing:.12em; }
    h1 { margin:0; }
    .heading > span { color:#64748b; }
    .panel,.error,.notice { padding:16px; border-radius:10px; background:white; border:1px solid #e2e8f0; }
    .error { background:#fff1f2; color:#9f1239; border-color:#fecdd3; }
    .table-wrap { overflow:auto; background:white; border:1px solid #e2e8f0; border-radius:12px; }
    table { width:100%; border-collapse:collapse; }
    th,td { text-align:left; padding:14px 16px; border-bottom:1px solid #edf2f7; }
    th { color:#64748b; font-size:12px; text-transform:uppercase; letter-spacing:.06em; }
    tr:last-child td { border-bottom:0; }
    code { color:#4338ca; background:#eef2ff; padding:3px 6px; border-radius:5px; }
    .notice { margin-top:14px; color:#64748b; }
  `,
})
export class CategoriesComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly categories = signal<Category[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');

  async ngOnInit(): Promise<void> {
    try {
      const response = await firstValueFrom(this.api.categories());
      this.categories.set(response.categories);
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Categories could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }
}
