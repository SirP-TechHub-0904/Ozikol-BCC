import { Pipe, PipeTransform } from '@angular/core';
import { SettingsService } from '../services/settings.service';

/**
 * Resolves centrally governed tenant user terminology labels (Rule 28).
 * Supported keys:
 * - 'user'      -> InternalUserTermSingular (fallback: 'User')
 * - 'users'     -> InternalUserTermPlural   (fallback: 'Users')
 * - 'customer'  -> CustomerTermSingular     (fallback: 'Customer')
 * - 'customers' -> CustomerTermPlural       (fallback: 'Customers')
 */
@Pipe({
  name: 'term',
  standalone: true,
  pure: false
})
export class TermPipe implements PipeTransform {
  constructor(private settings: SettingsService) {}

  transform(key: 'user' | 'users' | 'customer' | 'customers'): string {
    switch (key) {
      case 'user':
        return this.settings.userTermSingular;
      case 'users':
        return this.settings.userTermPlural;
      case 'customer':
        return this.settings.customerTermSingular;
      case 'customers':
        return this.settings.customerTermPlural;
      default:
        return 'User';
    }
  }
}
