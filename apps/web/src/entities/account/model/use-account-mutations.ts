import { useMutation } from "@tanstack/react-query";

import { disableSafeMode, putPreferences } from "../api/account-queries";
import { authApi, type SignUpInput } from "../api/auth-client";
import type { Preferences } from "./types";

export const usePutPreferences = () =>
  useMutation({ mutationFn: (preferences: Preferences) => putPreferences(preferences) });

export const useDisableSafeMode = () => useMutation({ mutationFn: () => disableSafeMode() });

export const useSignUp = () => useMutation({ mutationFn: (input: SignUpInput) => authApi.signUp(input) });

export const useRequestPasswordReset = () =>
  useMutation({ mutationFn: (email: string) => authApi.requestReset(email) });

export const useResetPassword = () =>
  useMutation({
    mutationFn: ({ token, password }: { token: string; password: string }) =>
      authApi.resetPassword(token, password),
  });

export const useResendVerification = () =>
  useMutation({ mutationFn: (email: string) => authApi.resendVerification(email) });

export const useLogIn = () =>
  useMutation({
    mutationFn: ({
      identifier,
      password,
      rememberMe,
    }: {
      identifier: string;
      password: string;
      rememberMe: boolean;
    }) => authApi.logIn(identifier, password, rememberMe),
  });

export const useLogOut = () => useMutation({ mutationFn: () => authApi.logOut() });
