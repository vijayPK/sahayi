import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../services/api.service';
import { LoginResponse, RefreshResponse, UserProfile } from './auth.models';

@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly api = inject(ApiService);
  private readonly accessTokenSignal = signal<string | null>(null);
  private readonly refreshTokenSignal = signal<string | null>(null);
  private readonly profileSignal = signal<UserProfile | null>(null);
  private refreshInFlight: Promise<string> | null = null;

  readonly accessToken = this.accessTokenSignal.asReadonly();
  readonly refreshToken = this.refreshTokenSignal.asReadonly();
  readonly profile = this.profileSignal.asReadonly();
  readonly isAdministrator = computed(
    () => this.profileSignal()?.roles.includes('ADMINISTRATOR') ?? false,
  );

  async login(identifier: string, password: string): Promise<UserProfile> {
    const response = await firstValueFrom(this.api.login(identifier, password));
    this.applyTokens(response);

    const profile = await this.loadProfile();
    if (!profile.roles.includes('ADMINISTRATOR')) {
      this.clear();
      throw new Error('This account does not have the Administrator role.');
    }
    return profile;
  }

  async loadProfile(): Promise<UserProfile> {
    const response = await firstValueFrom(this.api.profile());
    this.profileSignal.set(response.user);
    return response.user;
  }

  refreshAccessToken(): Promise<string> {
    if (this.refreshInFlight) return this.refreshInFlight;

    const refreshToken = this.refreshTokenSignal();
    if (!refreshToken) return Promise.reject(new Error('No active session'));

    this.refreshInFlight = firstValueFrom(this.api.refresh(refreshToken))
      .then((response: RefreshResponse) => {
        this.applyTokens(response);
        this.profileSignal.set(response.user);
        if (!response.user.roles.includes('ADMINISTRATOR')) {
          this.clear();
          throw new Error('This account is not an Administrator.');
        }
        return response.accessToken;
      })
      .finally(() => {
        this.refreshInFlight = null;
      });

    return this.refreshInFlight;
  }

  async logout(): Promise<void> {
    const refreshToken = this.refreshTokenSignal();
    try {
      if (refreshToken) await firstValueFrom(this.api.logout(refreshToken));
    } finally {
      this.clear();
    }
  }

  clear(): void {
    this.accessTokenSignal.set(null);
    this.refreshTokenSignal.set(null);
    this.profileSignal.set(null);
  }

  private applyTokens(response: LoginResponse | RefreshResponse): void {
    this.accessTokenSignal.set(response.accessToken);
    this.refreshTokenSignal.set(response.refreshToken);
  }
}
