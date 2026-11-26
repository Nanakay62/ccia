export interface PilotChurchQuote {
  readonly id: string;
  readonly churchName: string;
  readonly location: string;
  readonly quote: string;
  readonly speakerName: string;
  readonly speakerRole: string;
  readonly logoUrl?: string;
}

export interface LandingSiteConfig {
  readonly appDomain: string;
  readonly supportEmail: string;
  readonly whatsappHref: string;
  readonly whatsappDisplay: string;
  readonly demoContactHref: string;
  readonly demoContactLabel: string;
  readonly privacyPolicyHref: string;
  readonly dataProtectionHref: string;
  readonly pilotChurchQuotes: readonly PilotChurchQuote[];
}

/**
 * Single configuration source for public landing page contacts, policies,
 * demo requests, and approved pilot church endorsements.
 *
 * Any empty string or empty array is automatically hidden from visitors.
 * Privacy Policy and Data Protection Policy URLs must be populated before launch.
 */
export const LANDING_SITE_CONFIG: LandingSiteConfig = {
  appDomain: 'ecclesiabooks.gh',
  supportEmail: 'hello@ecclesiabooks.gh',
  whatsappHref: '',
  whatsappDisplay: '',
  demoContactHref: '',
  demoContactLabel: '',
  privacyPolicyHref: '',
  dataProtectionHref: '',
  pilotChurchQuotes: [],
};
