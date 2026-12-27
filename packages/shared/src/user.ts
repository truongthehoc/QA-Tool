export type UserRole = 'admin' | 'operator';

export interface UserDTO {
  id: number;
  username: string;
  email: string | null;
  role: UserRole;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  user: Pick<UserDTO, 'id' | 'username' | 'email' | 'role'>;
}

export interface CreateUserRequest {
  username: string;
  email?: string | null;
  password: string;
  role: UserRole;
  is_active?: boolean;
}

export interface UpdateUserRequest {
  username?: string;
  email?: string | null;
  password?: string;
  role?: UserRole;
  is_active?: boolean;
}

