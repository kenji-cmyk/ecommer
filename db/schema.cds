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
  kind           : String(12) enum {
    order;
    deposit;
    payment;
    refund;
  } not null;
  status         : String(24) enum {
    pending;
    partially_paid;
    paid;
    completed;
    credited;
    rejected;
    refunded;
    cancelled;
  } not null;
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
  kind         : String(12) enum {
    opening;
    deposit;
    payment;
    refund;
  } not null;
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

type PaymentPlan   : String(12) enum {
  deposit;
  full;
}

type PositiveCents : Integer64;
type TopUpCents    : Integer64;
type Quantity      : Integer;
