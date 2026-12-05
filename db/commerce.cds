namespace cmna.ruway;

entity Wallets {
  key owner   : String(80);
      balance : Integer64 not null default 0;
}

entity Purchases {
  key ID             : UUID;
      owner          : String(80) not null;
      kind           : String(12) not null;
      status         : String(24) not null;
      amount         : Integer64 not null;
      orderID        : UUID;
      paymentPlan    : String(12) not null default 'full';
      depositAmount  : Integer64 not null default 0;
      paidAmount     : Integer64 not null default 0;
      refundedAmount : Integer64 not null default 0;
      reason         : String(500);
      requestHash    : String(64);
      requestedBy    : String(80);
      createdAt      : Timestamp not null;
      processedBy    : String(80);
      processedAt    : Timestamp;
      items          : Composition of many PurchaseItems
                         on items.purchase = $self;
}

@assert.unique.activity: [activityID]
entity WalletEntries {
  key ID           : UUID;
      owner        : String(80) not null;
      activityID   : UUID;
      kind         : String(12) not null;
      amount       : Integer64 not null;
      balanceAfter : Integer64 not null;
      createdAt    : Timestamp not null;
}

entity PurchaseItems {
  key purchase  : Association to Purchases;
  key variantID : String(20);
      name      : String(120) not null;
      size      : String(12) not null;
      quantity  : Integer not null;
      unitCents : Integer64 not null;
}
