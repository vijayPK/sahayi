import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ApiService } from '../services/api.service';
import { SessionService } from './session.service';

describe('SessionService', () => {
  it('accepts an account with the Administrator role', async () => {
    const api = {
      login: () =>
        of({
          accessToken: 'access',
          refreshToken: 'refresh',
          tokenType: 'Bearer',
          expiresIn: 900,
          user: {
            id: '1',
            fullName: 'Admin',
            email: 'admin@example.test',
            mobileNumber: '+10000000000',
            emailVerified: true,
            mobileVerified: false,
            active: true,
            activeRole: null,
            roles: ['ADMINISTRATOR'],
            employeeCategories: [],
          },
        }),
      profile: () =>
        of({
          user: {
            id: '1',
            fullName: 'Admin',
            email: 'admin@example.test',
            mobileNumber: '+10000000000',
            emailVerified: true,
            mobileVerified: false,
            active: true,
            activeRole: null,
            roles: ['ADMINISTRATOR'],
            employeeCategories: [],
          },
        }),
    };

    TestBed.configureTestingModule({
      providers: [SessionService, { provide: ApiService, useValue: api }],
    });
    const session = TestBed.inject(SessionService);

    await session.login('admin@example.test', 'password');

    expect(session.accessToken()).toBe('access');
    expect(session.isAdministrator()).toBe(true);
  });

  it('rejects a non-administrator account', async () => {
    const api = {
      login: () =>
        of({
          accessToken: 'access',
          refreshToken: 'refresh',
          tokenType: 'Bearer',
          expiresIn: 900,
          user: {
            id: '2',
            fullName: 'Employee',
            email: 'employee@example.test',
            mobileNumber: '+10000000001',
            emailVerified: true,
            mobileVerified: false,
            active: true,
            activeRole: 'EMPLOYEE',
            roles: ['EMPLOYEE'],
            employeeCategories: [],
          },
        }),
      profile: () =>
        of({
          user: {
            id: '2',
            fullName: 'Employee',
            email: 'employee@example.test',
            mobileNumber: '+10000000001',
            emailVerified: true,
            mobileVerified: false,
            active: true,
            activeRole: 'EMPLOYEE',
            roles: ['EMPLOYEE'],
            employeeCategories: [],
          },
        }),
    };

    TestBed.configureTestingModule({
      providers: [SessionService, { provide: ApiService, useValue: api }],
    });
    const session = TestBed.inject(SessionService);

    await expect(
      session.login('employee@example.test', 'password'),
    ).rejects.toThrow('does not have the Administrator role');
    expect(session.accessToken()).toBeNull();
  });
});
