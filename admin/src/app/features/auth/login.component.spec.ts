import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LoginComponent } from './login.component';
import { SessionService } from '../../core/auth/session.service';

describe('LoginComponent', () => {
  it('requires both login fields', async () => {
    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        {
          provide: SessionService,
          useValue: {
            login: () => Promise.resolve(),
            clear: () => undefined,
            accessToken: () => null,
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    expect(component.form.valid).toBe(false);
    component.form.controls.identifier.setValue('admin@example.test');
    expect(component.form.valid).toBe(false);
    component.form.controls.password.setValue('password');
    expect(component.form.valid).toBe(true);
  });
});
