import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  LoginResponse,
  RefreshResponse,
  UserProfile,
} from '../auth/auth.models';

export interface Category {
  id: string;
  name: string;
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl;

  login(identifier: string, password: string): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(`${this.baseUrl}/auth/login`, {
      identifier,
      password,
    });
  }

  refresh(refreshToken: string): Observable<RefreshResponse> {
    return this.http.post<RefreshResponse>(
      `${this.baseUrl}/auth/refresh`,
      { refreshToken },
    );
  }

  logout(refreshToken: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(
      `${this.baseUrl}/auth/logout`,
      { refreshToken },
    );
  }

  profile(): Observable<{ user: UserProfile }> {
    return this.http.get<{ user: UserProfile }>(`${this.baseUrl}/users/me`);
  }

  categories(): Observable<{ categories: Category[] }> {
    return this.http.get<{ categories: Category[] }>(
      `${this.baseUrl}/categories`,
    );
  }

  category(categoryId: string): Observable<{ category: Category }> {
    return this.http.get<{ category: Category }>(
      `${this.baseUrl}/categories/${encodeURIComponent(categoryId)}`,
    );
  }

  health(): Observable<{ status: string }> {
    return this.http.get<{ status: string }>(
      `${this.baseUrl.replace('/api/v1', '')}/health`,
    );
  }
}
