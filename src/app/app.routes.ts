import { Routes } from '@angular/router';
import { Home } from './pages/home';
import { Product } from './pages/product';

export const routes: Routes = [
  { path: '', component: Home },
  { path: 'products/:id', component: Product },
];
