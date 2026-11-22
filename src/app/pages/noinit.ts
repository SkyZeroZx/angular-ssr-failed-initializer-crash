import { Component, inject, OnInit, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ResolveFn } from '@angular/router';
import { firstValueFrom } from 'rxjs';

const API = 'http://127.0.0.1:4401/api/user';

// subscribe() with no error callback, a common way for a component to load data.
@Component({ selector: 'app-sub', template: `<h1>sub {{ name() }}</h1>` })
export class SubPage {
  protected readonly name = signal('');
  constructor() {
    inject(HttpClient)
      .get<{ name: string }>(API)
      .subscribe((u) => this.name.set(u.name));
  }
}

// async ngOnInit awaiting the call, no try/catch.
@Component({ selector: 'app-await', template: `<h1>await {{ name() }}</h1>` })
export class AwaitPage implements OnInit {
  private readonly http = inject(HttpClient);
  protected readonly name = signal('');
  async ngOnInit() {
    const u = await firstValueFrom(this.http.get<{ name: string }>(API));
    this.name.set(u.name);
  }
}

// A relative URL from a component: the Host-port case without an initializer.
@Component({ selector: 'app-rel', template: `<h1>rel {{ base() }}</h1>` })
export class RelPage {
  protected readonly base = signal('');
  constructor() {
    inject(HttpClient)
      .get<{ apiBase: string }>('/assets/config.json')
      .subscribe((c) => this.base.set(c.apiBase));
  }
}

export const userResolver: ResolveFn<unknown> = () => inject(HttpClient).get(API);
