export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  mobileNumber: string;
  emailVerified: boolean;
  mobileVerified: boolean;
  active: boolean;
  activeRole: string | null;
  roles: string[];
  employeeCategories: string[];
  placeName?: string | null;
  availabilityStatus?: string | null;
  location?: {
    latitude: number;
    longitude: number;
  } | null;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresIn: number;
  user: UserProfile;
}

export interface RefreshResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresIn: number;
  user: UserProfile;
}
