import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';
import { LoginComponent } from './features/auth/login.component';
import { AdminShellComponent } from './shared/admin-shell.component';

export const routes: Routes = [
  { path: 'login', component: LoginComponent },
  {
    path: '',
    component: AdminShellComponent,
    canActivate: [authGuard],
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./features/dashboard/dashboard.component').then(
            (module) => module.DashboardComponent,
          ),
      },
      {
        path: 'categories',
        loadComponent: () =>
          import('./features/categories/categories.component').then(
            (module) => module.CategoriesComponent,
          ),
      },
      {
        path: 'administration',
        loadComponent: () =>
          import('./features/dependencies/dependencies.component').then(
            (module) => module.DependenciesComponent,
          ),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
