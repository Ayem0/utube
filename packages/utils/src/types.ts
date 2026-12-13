declare const error: unique symbol;

export type TypeError<Message extends string> = {
  readonly [error]: Message;
};

export type HasDuplicates<T extends readonly unknown[]> = T extends readonly [
  infer Head,
  ...infer Tail,
]
  ? Head extends Tail[number]
    ? true
    : HasDuplicates<Tail>
  : false;

export type Entry<T> = T extends object
  ? {
      [K in keyof T]: [K, T[K]];
    }[keyof T]
  : never;

export type PickUnion<T, U extends T> = U;
