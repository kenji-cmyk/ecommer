using {cmna.ruway as db} from './schema';

annotate db.PositiveCents with @assert.range: [
  1,
  9007199254740991
];

annotate db.TopUpCents with @assert.range: [
  1,
  100000000
];

annotate db.Quantity with @assert.range: [
  1,
  20
];

annotate db.PaymentPlan with @assert.range;

annotate db.Looks with {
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

annotate db.Products with {
  name  @mandatory;
  price @assert.range: [
    0,
    99999999.99
  ];
};

annotate db.LookItems with {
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

annotate db.Variants with @assert.unique.sizePerProduct: [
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

annotate db.Wallets with {
  owner   @mandatory;
  balance @assert.range: [
    0,
    9007199254740991
  ];
};

annotate db.Purchases with {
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

annotate db.WalletEntries with @assert.unique.activity: [activityID] {
  owner        @mandatory;
  kind         @mandatory  @assert.range;
  balanceAfter @assert.range                       : [
    0,
    9007199254740991
  ];
};

annotate db.PurchaseItems with {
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
