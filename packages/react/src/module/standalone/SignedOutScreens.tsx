import { ResetPassword as ResetPasswordPage, SignIn as SignInPage, type ResetPasswordProps, type SignInProps } from '../../session';
import { ModuleBoundary } from '../error-boundary';

/**
 * The screens without a session, with the same error boundary of the standalone screens (D325): an error while they draw
 * shows the message and **Tentar de novo** in their place and never reaches the host app page. `session` cannot wrap them
 * itself: it does not import `module`.
 */
export function SignIn(props: SignInProps) {
  return (
    <ModuleBoundary theme={props.theme}>
      <SignInPage {...props} />
    </ModuleBoundary>
  );
}

export function ResetPassword(props: ResetPasswordProps) {
  return (
    <ModuleBoundary theme={props.theme}>
      <ResetPasswordPage {...props} />
    </ModuleBoundary>
  );
}
