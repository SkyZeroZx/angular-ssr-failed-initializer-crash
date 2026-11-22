import { EnvironmentProviders, Provider, provideZoneChangeDetection } from '@angular/core';

// Builds that load zone.js (`polyfills: ["zone.js"]`): a zone-based application, as every project
// created before zoneless became the default still is.
export const changeDetection: (Provider | EnvironmentProviders)[] = [
  provideZoneChangeDetection({ eventCoalescing: true }),
];
