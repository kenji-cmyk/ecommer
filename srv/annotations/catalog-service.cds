using {CatalogService} from '../catalog-service';

annotate CatalogService with @(
  path    : '/odata/v4/catalog',
  requires: 'any'
);

annotate CatalogService.Looks with @(
  readonly,
  cds.redirection.target: true
);

annotate CatalogService.LookItems with @(
  readonly,
  cds.redirection.target: true
);

annotate CatalogService.Products with @(
  readonly,
  cds.redirection.target: true
);

annotate CatalogService.Variants with @(
  readonly,
  cds.redirection.target: true
);
