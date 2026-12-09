import { Component } from '@angular/core';

@Component({
  standalone: true,
  template: `
    <section>
      <div class="heading">
        <p>BACKEND DEPENDENCIES</p>
        <h1>Administration APIs not available yet</h1>
      </div>
      <p class="intro">
        This portal does not provide fake administration. The backend must add
        administrator-only APIs and authorization before these operations can be
        implemented safely.
      </p>
      <div class="grid">
        @for (item of dependencies; track item.title) {
          <article>
            <h2>{{ item.title }}</h2>
            <p>{{ item.detail }}</p>
            <span>Backend work required</span>
          </article>
        }
      </div>
    </section>
  `,
  styles: `
    .heading p { margin:0 0 5px; color:#6366f1; font-size:12px; font-weight:800; letter-spacing:.12em; }
    h1 { margin:0; }
    .intro { max-width:760px; color:#64748b; line-height:1.6; }
    .grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; margin-top:20px; }
    article { padding:18px; background:white; border:1px solid #e2e8f0; border-radius:12px; }
    article h2 { margin:0 0 8px; font-size:17px; }
    article p { min-height:48px; margin:0 0 12px; color:#64748b; line-height:1.5; }
    article span { color:#b45309; background:#fffbeb; border-radius:999px; padding:5px 8px; font-size:12px; font-weight:750; }
    @media (max-width:760px) { .grid { grid-template-columns:1fr; } }
  `,
})
export class DependenciesComponent {
  readonly dependencies = [
    {
      title: 'Administrator provisioning',
      detail: 'Authorize backend provision/removal of administrator roles. Public registration must continue to reject administrators.',
    },
    {
      title: 'User and account management',
      detail: 'Add listing, search, filtering, details, role display, account status, suspension/restoration and audit APIs.',
    },
    {
      title: 'Category administration',
      detail: 'Add duplicate-safe create, edit and activate/deactivate APIs with server-side validation.',
    },
    {
      title: 'Cross-platform job management',
      detail: 'Add administrator-authorized job, occurrence, assignment, completion and cancellation visibility/actions.',
    },
    {
      title: 'Platform dashboard',
      detail: 'Provide explicit aggregate metrics and recent activity with stable date ranges and data definitions.',
    },
    {
      title: 'Reports and notifications',
      detail: 'Add reliable report data, exports, push summaries and worker/notification monitoring without exposing secrets.',
    },
  ];
}
