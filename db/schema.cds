namespace cmna.ruway;

using {cuid, managed} from '@sap/cds/common';

entity Looks : managed {
  key ID              : String(12);
      position        : Integer not null;
      name            : String(100) not null;
      description     : String(255);
      image           : String(500) not null;
      imageLarge      : String(500) not null;
      discountPercent : Integer not null default 10;
      items           : Composition of many LookItems
                          on items.look = $self;
}

entity Products : managed {
  key ID          : String(80);
      name        : String(120) not null;
      vendor      : String(100) not null;
      category    : String(40) not null;
      price       : Decimal(10, 2) not null;
      image       : String(500) not null;
      imageHeight : Integer not null;
      url         : String(500) not null;
      optionLabel : String(40) not null;
      variants    : Composition of many Variants
                      on variants.product = $self;
}

entity LookItems : managed {
  key look     : Association to Looks;
  key position : Integer;
      product  : Association to Products not null;
      pinX     : Integer not null;
      pinY     : Integer not null;
      isNew    : Boolean not null default false;
}

entity Variants : managed {
  key ID       : String(20);
      product  : Association to Products not null;
      position : Integer not null;
      size     : String(12) not null;
      stock    : Integer not null default 0;
}

entity Wallets : managed {
  key owner   : String(80);
      balance : Integer64 not null default 0;
}

entity Purchases : cuid, managed {
  owner          : String(80) not null;
  kind           : PurchaseKind not null;
  status         : PurchaseStatus not null;
  amount         : Integer64 not null;
  orderID        : UUID;
  paymentPlan    : PaymentPlan not null default 'full';
  depositAmount  : Integer64 not null default 0;
  paidAmount     : Integer64 not null default 0;
  refundedAmount : Integer64 not null default 0;
  reason         : String(500);
  requestHash    : String(64);
  requestedBy    : String(80);
  processedBy    : String(80);
  processedAt    : Timestamp;
  items          : Composition of many PurchaseItems
                     on items.purchase = $self;
}

entity WalletEntries : cuid, managed {
  owner        : String(80) not null;
  activityID   : UUID;
  kind         : LedgerKind not null;
  amount       : Integer64 not null;
  balanceAfter : Integer64 not null;
}

entity PurchaseItems : managed {
  key purchase  : Association to Purchases;
  key variantID : String(20);
      name      : String(120) not null;
      size      : String(12) not null;
      quantity  : Integer not null;
      unitCents : Integer64 not null;
}

type PurchaseKind    : String(12) enum {
  order;
  deposit;
  payment;
  refund;
}

type PurchaseStatus  : String(24) enum {
  pending;
  partially_paid;
  paid;
  credited;
  rejected;
  refunded;
  cancelled;
}

type PaymentPlan     : String(12) enum {
  deposit;
  full;
}

type PaymentMode     : String(12) enum {
  deposit;
  full;
  balance;
}

type PaymentDecision : String(12) enum {
  approve;
  reject;
  refund;
}

type LedgerKind      : String(12) enum {
  opening;
  deposit;
  payment;
  refund;
}

type PositiveCents   : Integer64;
type TopUpCents      : Integer64;
type Quantity        : Integer;

annotate PositiveCents with @assert.range: [
  1,
  9007199254740991
];

annotate TopUpCents with @assert.range: [
  1,
  100000000
];

annotate Quantity with @assert.range: [
  1,
  20
];

annotate PaymentPlan with @assert.range;
annotate PaymentMode with @assert.range;
annotate PaymentDecision with @assert.range;

annotate Looks with {
  name            @mandatory;
  position        @assert.range: [
    0,
    2147483647
  ];
  discountPercent @assert.range: [
    0,
    100
  ];
};

annotate Products with {
  name  @mandatory;
  price @assert.range: [
    0,
    99999999.99
  ];
};

annotate LookItems with {
  product @mandatory;
  pinX    @assert.range: [
    0,
    100
  ];
  pinY    @assert.range: [
    0,
    100
  ];
};

annotate Variants with @assert.unique.sizePerProduct: [
  product,
  size
] {
  product @mandatory;
  size    @mandatory;
  stock   @assert.range                             : [
    0,
    2147483647
  ];
};

annotate Wallets with {
  owner   @mandatory;
  balance @assert.range: [
    0,
    9007199254740991
  ];
};

annotate Purchases with {
  owner          @mandatory;
  kind           @mandatory  @assert.range;
  status         @mandatory  @assert.range;
  amount         @assert.range: [
    1,
    9007199254740991
  ];
  depositAmount  @assert.range: [
    0,
    9007199254740991
  ];
  paidAmount     @assert.range: [
    0,
    9007199254740991
  ];
  refundedAmount @assert.range: [
    0,
    9007199254740991
  ];
};

annotate WalletEntries with @assert.unique.activity: [activityID] {
  owner        @mandatory;
  kind         @mandatory  @assert.range;
  balanceAfter @assert.range                       : [
    0,
    9007199254740991
  ];
};

annotate PurchaseItems with {
  name      @mandatory;
  size      @mandatory;
  quantity  @assert.range: [
    1,
    20
  ];
  unitCents @assert.range: [
    0,
    9007199254740991
  ];
};
