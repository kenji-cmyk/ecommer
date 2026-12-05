namespace cmna.ruway;

entity Wallets {
  key owner   : String(80);
      balance : Integer64 not null default 0;
}

entity Purchases {
  key ID          : UUID;
      owner       : String(80) not null;
      kind        : String(12) not null;
      status      : String(12) not null;
      amount      : Integer64 not null;
      createdAt   : Timestamp not null;
      processedBy : String(80);
      items       : Composition of many PurchaseItems
                      on items.purchase = $self;
}

entity PurchaseItems {
  key purchase  : Association to Purchases;
  key variantID : String(20);
      name      : String(120) not null;
      size      : String(12) not null;
      quantity  : Integer not null;
      unitCents : Integer64 not null;
}
