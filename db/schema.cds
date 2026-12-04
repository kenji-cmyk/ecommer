namespace cmna.ruway;

entity Looks {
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

entity Products {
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

entity LookItems {
  key look     : Association to Looks;
  key position : Integer;
      product  : Association to Products not null;
      pinX     : Integer not null;
      pinY     : Integer not null;
      isNew    : Boolean not null default false;
}

@assert.unique.sizePerProduct: [
  product,
  size
]
entity Variants {
  key ID       : String(20);
      product  : Association to Products not null;
      position : Integer not null;
      size     : String(12) not null;
      stock    : Integer not null default 0 @assert.range: [
        0,
        2147483647
      ];
}
