import { EnvironmentProviders, Provider } from '@angular/core';

// Default build: zoneless, which is what `ng new` 22.3.0 generates (no provider needed).
// The `zone` configuration and the `build-legacy` target replace this file with
// change-detection.zone.ts (see angular.json, fileReplacements).
export const changeDetection: (Provider | EnvironmentProviders)[] = [];
