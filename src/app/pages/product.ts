import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

@Component({
  selector: 'app-product',
  template: `<h1>Product {{ id }}</h1>`,
})
export class Product {
  protected readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id');
}
