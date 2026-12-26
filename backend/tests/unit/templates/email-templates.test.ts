import { describe, expect, it } from 'vitest';
import { getActivationEmailTemplate } from '../../../src/templates/emails/activation.template';
import { getDeactivationEmailTemplate } from '../../../src/templates/emails/deactivation.template';
import { getForgotPasswordEmailTemplate } from '../../../src/templates/emails/forgot-password.template';
import { getOnboardingEmailTemplate } from '../../../src/templates/emails/onboarding.template';

// A name someone could type into the public sign-up form to inject a link into our emails
const HOSTILE_NAME = 'Jane <a href="https://evil.example">Reset here</a>';
const SAFE_NAME = 'Jane &lt;a href=&quot;https://evil.example&quot;&gt;Reset here&lt;/a&gt;';

describe('email templates', () => {
  it.each([
    ['activation', () => getActivationEmailTemplate(HOSTILE_NAME)],
    ['deactivation', () => getDeactivationEmailTemplate(HOSTILE_NAME)],
    ['forgot password', () => getForgotPasswordEmailTemplate(HOSTILE_NAME, '123456')],
    ['onboarding', () => getOnboardingEmailTemplate(HOSTILE_NAME, 'jane@example.com', 'COLLABORATOR', '@Tempabc1')],
  ])('the %s email shows the name as text, not as HTML', (_name, render) => {
    const html = render();

    expect(html).toContain(SAFE_NAME);
    expect(html).not.toContain('href="https://evil.example"');
  });

  it('the onboarding email still contains the login details', () => {
    const html = getOnboardingEmailTemplate('Jane', 'jane@example.com', 'COLLABORATOR', '@Temp0a1b2c3d1');

    expect(html).toContain('mailto:jane@example.com');
    expect(html).toContain('@Temp0a1b2c3d1');
    expect(html).toContain('COLLABORATOR');
  });

  it('the forgot password email contains the code', () => {
    expect(getForgotPasswordEmailTemplate('Jane', '482913')).toContain('482913');
  });
});
