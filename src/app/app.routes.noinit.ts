import { Routes } from '@angular/router';
import { Home } from './pages/home';
import { Product } from './pages/product';
import { AwaitPage, RelPage, SubPage, userResolver } from './pages/noinit';

export const routes: Routes = [
  { path: '', component: Home },
  { path: 'products/:id', component: Product },
  { path: 'sub/:id', component: SubPage },
  { path: 'await/:id', component: AwaitPage },
  { path: 'rel/:id', component: RelPage },
  { path: 'resolve/:id', component: Product, resolve: { user: userResolver } },
];
