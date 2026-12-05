using {ShopService} from '../shop-service';

annotate ShopService with @(
  path    : '/odata/v4/shop',
  requires: 'User'
);

annotate ShopService.Activity with @(
  readonly,
  restrict: [
    {
      grant: 'READ',
      to   : 'User',
      where: 'owner = $user'
    },
    {
      grant: 'READ',
      to   : 'Admin'
    }
  ]
);

annotate ShopService.Items with @(
  readonly,
  restrict: [
    {
      grant: 'READ',
      to   : 'User',
      where: 'purchase.owner = $user'
    },
    {
      grant: 'READ',
      to   : 'Admin'
    }
  ]
);

annotate ShopService.Ledger with @(
  readonly,
  restrict: [
    {
      grant: 'READ',
      to   : 'User',
      where: 'owner = $user'
    },
    {
      grant: 'READ',
      to   : 'Admin'
    }
  ]
);

annotate ShopService.CartItem with {
  id       @mandatory;
  quantity @mandatory;
};

annotate ShopService.quote(items @mandatory );
annotate ShopService.checkoutQuote(items @mandatory );
annotate ShopService.checkout(ID  @mandatory,  items  @mandatory,  expectedCents  @mandatory  );
annotate ShopService.deposit(ID  @mandatory,  cents  @mandatory  );
annotate ShopService.requestPayment(ID  @mandatory,  orderID  @mandatory,  mode  @mandatory  @assert.range  );
annotate ShopService.requestRefund(ID  @mandatory,  orderID  @mandatory,  reason  @mandatory  );
annotate ShopService.cancelOrder(ID @mandatory );
annotate ShopService.processActivity with @requires: 'Admin';
annotate ShopService.processActivity(ID  @mandatory,  decision  @mandatory  @assert.range  );
