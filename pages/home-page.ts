import { expect, test, type Locator, type Page } from '@playwright/test';
import { BasePage } from './base-page';
import { ItemPage } from './item-page';

export type SortOption = (typeof HomePage.TEXTS.sortOptions)[keyof typeof HomePage.TEXTS.sortOptions];

/**
 * The catalog at `/`: brand and type filters, product grid, sort control, pagination and the
 * no-results state.
 *
 * Filter options are links that toggle a `brand` or `type` query parameter. Selections within a
 * group combine as OR, across groups as AND. Each option shows how many products it would leave,
 * and an option that would leave none is disabled.
 *
 * Source: eShop `src/WebApp/Components/Pages/Catalog/Catalog.razor`,
 * `src/WebAppComponents/Catalog/CatalogSearch.razor`, `src/WebAppComponents/Catalog/CatalogListItem.razor`,
 * `src/WebApp/wwwroot/js/catalog-sort.js`.
 */
export class HomePage extends BasePage {
  /** Text shown on the screen, used by locators and verifications. */
  static readonly TEXTS = {
    heading: 'Ready for a new adventure?',
    subtitle: 'Start the season with the latest in clothing and equipment.',
    filters: 'Filters',
    brandHeading: 'Brand',
    typeHeading: 'Type',
    allOption: 'All',
    clearAllFilters: 'Clear all filters',
    loading: 'Loading products',
    sortLabel: 'Sort',
    sortOptions: {
      nameAscending: 'Name: A to Z',
      nameDescending: 'Name: Z to A',
      priceAscending: 'Price: Low to High',
      priceDescending: 'Price: High to Low',
    },
    pagination: 'Catalog pages',
    previousPage: 'Previous page',
    nextPage: 'Next page',
    prev: 'Prev',
    next: 'Next',
    pageGap: '…',
    emptyHeading: 'No products match these filters',
    emptyMessage: 'Try removing a filter, or start over with the full collection.',
    /** The product count's word after the number: "1 product", "101 products". */
    productCount: { one: 'product', other: 'products' },
  } as const;

  /**
   * Products per catalog page (`PageSize` in eShop's `Catalog.razor`). A static fact about the
   * screen like `TEXTS`, so it sits beside it, ahead of the instance members §5 orders.
   */
  static readonly PAGE_SIZE = 9;

  /** The product count's text, "101 products" or "1 product", capturing the number. */
  static readonly PRODUCT_COUNT_PATTERN = new RegExp(`^(\\d+) (?:${HomePage.TEXTS.productCount.one}|${HomePage.TEXTS.productCount.other})$`);

  readonly URL_PATH = '/';
  protected readonly readyIndicator: Locator;
  readonly subtitle: Locator;

  // Filters panel
  readonly filtersPanel: Locator;
  /** Toggles the panel open and closed. Its text is "Filters", then the active filter count when there is one. */
  readonly filtersSummary: Locator;
  /** Rendered only while at least one brand or type is selected. */
  readonly filtersClearAllLink: Locator;
  readonly brandFilterGroup: Locator;
  readonly typeFilterGroup: Locator;
  readonly allBrandsLink: Locator;
  readonly allTypesLink: Locator;
  /** The selected brand options, or "All" when no brand is selected. */
  readonly selectedBrandFilters: Locator;
  /** The selected type options, or "All" when no type is selected. */
  readonly selectedTypeFilters: Locator;
  /** Each brand option's label without its count, in the order listed: "All" first, then the brands. */
  readonly brandFilterLabels: Locator;
  /** Each type option's label without its count, in the order listed: "All" first, then the types. */
  readonly typeFilterLabels: Locator;

  // Results
  /** "101 products", "1 product". Rendered only when there are results. */
  readonly productCount: Locator;
  /** Its accessible name is "Sort" followed by the selected option, such as "Sort Name: A to Z". */
  readonly sortCombobox: Locator;
  readonly sortListbox: Locator;
  readonly productGrid: Locator;
  /** Every product card on the current page; each card is one link to its item page. */
  readonly productLinks: Locator;
  /** Each product card's name, in the order the cards are shown. */
  readonly productNames: Locator;
  /** Each product card's price ("$89.99"), in the order the cards are shown. */
  readonly productPrices: Locator;
  /** Each product card's brand, shown over its picture, in the order the cards are shown. */
  readonly productBrands: Locator;
  /** Rendered only when results span more than one page (`HomePage.PAGE_SIZE` products per page). */
  readonly pagination: Locator;
  /** Absent on the first page, where "Prev" is plain text. */
  readonly previousPageLink: Locator;
  /** Absent on the last page, where "Next" is plain text. */
  readonly nextPageLink: Locator;
  /** "Prev": the previous page link, or on the first page plain text marked `aria-disabled`. */
  readonly previousPageControl: Locator;
  /** "Next": the next page link, or on the last page plain text marked `aria-disabled`. */
  readonly nextPageControl: Locator;
  /** The page numbers and the "…" gaps between them, in order. */
  readonly pageNumbers: Locator;
  readonly currentPage: Locator;
  readonly emptyHeading: Locator;
  readonly emptyMessage: Locator;
  readonly emptyClearFiltersLink: Locator;
  // Unverified: from Catalog.razor, renders only while products are still streaming in (catalogResult is null).
  readonly loadingStatus: Locator;

  constructor(page: Page) {
    super(page);
    this.readyIndicator = page.getByRole('heading', { name: HomePage.TEXTS.heading });
    this.subtitle = page.getByText(HomePage.TEXTS.subtitle);

    this.filtersPanel = page.getByRole('complementary');
    // <summary> has no role in the accessibility tree.
    this.filtersSummary = this.filtersPanel.getByRole('group').locator('summary');
    this.filtersClearAllLink = this.filtersPanel.getByRole('link', { name: HomePage.TEXTS.clearAllFilters });
    // The groups have no role or accessible name, and both contain an "All" link; the class plus
    // the group's heading tells them apart.
    this.brandFilterGroup = this.filtersPanel
      .locator('.catalog-search-group')
      .filter({ has: page.getByRole('heading', { name: HomePage.TEXTS.brandHeading }) });
    this.typeFilterGroup = this.filtersPanel
      .locator('.catalog-search-group')
      .filter({ has: page.getByRole('heading', { name: HomePage.TEXTS.typeHeading }) });
    this.allBrandsLink = this.brandFilter(HomePage.TEXTS.allOption);
    this.allTypesLink = this.typeFilter(HomePage.TEXTS.allOption);
    // Selection shows only as the "active" class; no attribute or role exposes it.
    this.selectedBrandFilters = this.brandFilterGroup.getByRole('link').and(page.locator('.active'));
    this.selectedTypeFilters = this.typeFilterGroup.getByRole('link').and(page.locator('.active'));
    // An option's label and count are two plain spans in its link; only the count's class tells them apart.
    this.brandFilterLabels = this.brandFilterGroup.getByRole('link').locator('span:not(.catalog-search-tag-count)');
    this.typeFilterLabels = this.typeFilterGroup.getByRole('link').locator('span:not(.catalog-search-tag-count)');

    this.productCount = page.getByText(HomePage.PRODUCT_COUNT_PATTERN);
    this.sortCombobox = page.getByRole('combobox', { name: new RegExp(`^${HomePage.TEXTS.sortLabel} `) });
    this.sortListbox = page.getByRole('listbox', { name: HomePage.TEXTS.sortLabel });
    // The grid has no role or accessible name; its class is the only hook.
    this.productGrid = page.locator('.catalog-items');
    this.productLinks = this.productGrid.getByRole('link');
    // The card's name, price and brand are plain spans with no role; their classes are the only hooks.
    this.productNames = this.productLinks.locator('.catalog-product-content .name');
    this.productPrices = this.productLinks.locator('.catalog-product-content .price');
    this.productBrands = this.productLinks.locator('.catalog-product-brand');
    this.pagination = page.getByRole('navigation', { name: HomePage.TEXTS.pagination });
    this.previousPageLink = this.pagination.getByRole('link', { name: HomePage.TEXTS.previousPage });
    this.nextPageLink = this.pagination.getByRole('link', { name: HomePage.TEXTS.nextPage });
    this.previousPageControl = this.pagination.getByText(HomePage.TEXTS.prev, { exact: true });
    this.nextPageControl = this.pagination.getByText(HomePage.TEXTS.next, { exact: true });
    // The gaps are aria-hidden and the current page has no role, so no role locator lists all three
    // kinds in order; the page-numbers wrapper's children are exactly them.
    this.pageNumbers = this.pagination.locator('.page-numbers > *');
    // The current page number is a span with aria-current but no role, so the accessibility tree doesn't expose it.
    this.currentPage = this.pagination.locator('[aria-current="page"]');
    this.emptyHeading = page.getByRole('heading', { name: HomePage.TEXTS.emptyHeading });
    this.emptyMessage = page.getByText(HomePage.TEXTS.emptyMessage);
    // The filters panel has a link with the same name; the empty state has no role to scope by.
    this.emptyClearFiltersLink = page
      .locator('.catalog-empty')
      .getByRole('link', { name: HomePage.TEXTS.clearAllFilters });
    this.loadingStatus = page.getByRole('status', { name: HomePage.TEXTS.loading });
  }

  /** A brand filter option. Its accessible name is the brand followed by its product count ("Daybird 10"). */
  brandFilter(brand: string): Locator {
    return this.brandFilterGroup.getByRole('link', { name: filterOptionName(brand) });
  }

  /** A type filter option. Its accessible name is the type followed by its product count ("Bags 16"). */
  typeFilter(type: string): Locator {
    return this.typeFilterGroup.getByRole('link', { name: filterOptionName(type) });
  }

  /**
   * One product card. Product names are not unique (two brands sell an "Apex Climbing Harness"),
   * so pass the brand when the name alone is ambiguous.
   */
  productLink(name: string, brand?: string): Locator {
    const byName = this.productLinks.filter({ has: this.page.getByText(name, { exact: true }) });
    return brand ? byName.filter({ has: this.page.getByText(brand, { exact: true }) }) : byName;
  }

  /** A numbered page link in the pagination. The current page is not a link. */
  pageLink(pageNumber: number): Locator {
    return this.pagination.getByRole('link', { name: String(pageNumber), exact: true });
  }

  async openProduct(name: string, brand?: string): Promise<ItemPage> {
    const label = brand ? `${name} by ${brand}` : name;
    return test.step(`Open product ${label}`, async () => {
      const link = this.productLink(name, brand);
      const href = await link.getAttribute('href');
      const itemId = Number(href?.match(/item\/(\d+)/)?.[1]);
      if (!Number.isInteger(itemId)) {
        throw new Error(`Product link for ${label} has no item id in its href: ${href}`);
      }
      await link.click();
      const itemPage = new ItemPage(this.page);
      await itemPage.verifyPageIsOpen({ itemId });
      return itemPage;
    });
  }

  /** Chooses a brand in the filters, adding it to the selection or removing it when selected. */
  async chooseBrand(brand: string): Promise<void> {
    await test.step(`Choose brand ${brand} in the filters`, () => this.chooseFilter(this.brandFilter(brand)));
  }

  /** Chooses a type in the filters, adding it to the selection or removing it when selected. */
  async chooseType(type: string): Promise<void> {
    await test.step(`Choose type ${type} in the filters`, () => this.chooseFilter(this.typeFilter(type)));
  }

  /** Chooses "All" in the brand filters, clearing the brand selection. */
  async chooseAllBrands(): Promise<void> {
    await test.step('Choose All brands in the filters', () => this.chooseFilter(this.allBrandsLink));
  }

  /** Follows "Clear all filters" in the filters panel and waits for the unfiltered catalog. */
  async clearAllFilters(): Promise<void> {
    await test.step('Clear all filters', async () => {
      const href = await this.filtersClearAllLink.getAttribute('href');
      if (!href) throw new Error('"Clear all filters" has no link');
      await this.filtersClearAllLink.click();
      await expect(this.page).toHaveURL(href);
      await expect(this.filtersClearAllLink).toBeHidden();
    });
  }

  /**
   * Asserts exactly these brands and types are selected in the filters; an empty list means the
   * group's "All" option is the selected one.
   */
  async verifySelectedFilters(selected: { brands: string[]; types: string[] }): Promise<void> {
    const label = (names: string[]) => (names.length ? names.join(', ') : HomePage.TEXTS.allOption);
    await test.step(`Verify brands ${label(selected.brands)} and types ${label(selected.types)} are selected`, async () => {
      const groups = [
        { selectedOptions: this.selectedBrandFilters, option: (name: string) => this.brandFilter(name), names: selected.brands },
        { selectedOptions: this.selectedTypeFilters, option: (name: string) => this.typeFilter(name), names: selected.types },
      ];
      for (const { selectedOptions, option, names } of groups) {
        const expected = names.length ? names : [HomePage.TEXTS.allOption];
        await expect(selectedOptions).toHaveCount(expected.length);
        for (const name of expected) {
          await expect(option(name), `${name} is selected`).toHaveClass(/\bactive\b/);
        }
      }
    });
  }

  /**
   * Asserts the current page lists exactly these products, in any order (the sort control
   * reorders them in the browser).
   */
  async verifyProducts(products: { name: string; brand: string }[]): Promise<void> {
    await test.step(`Verify the page lists ${products.length} expected products`, async () => {
      await expect(this.productLinks).toHaveCount(products.length);
      const occurrences = new Map<string, { name: string; brand: string; count: number }>();
      for (const product of products) {
        const key = `${product.name}\u0000${product.brand}`;
        const seen = occurrences.get(key);
        occurrences.set(key, { ...product, count: (seen?.count ?? 0) + 1 });
      }
      for (const { name, brand, count } of occurrences.values()) {
        await expect(this.productLink(name, brand), `${name} by ${brand}`).toHaveCount(count);
      }
    });
  }

  /**
   * Asserts a product's card shows that item's picture: the picture is named after the product,
   * comes from the web app's image address for the item id, and has loaded.
   */
  async verifyProductPicture(name: string, itemId: number): Promise<void> {
    await test.step(`Verify the card of ${name} shows the picture of item ${itemId}`, async () => {
      const picture = this.productLink(name).getByRole('img', { name, exact: true });
      await expect(picture).toBeVisible();
      await expect(picture).toHaveAttribute('src', new RegExp(`(^|/)product-images/${itemId}(\\?|$)`));
      await expect.poll(
        () => picture.evaluate(image => (image instanceof HTMLImageElement && image.complete ? image.naturalWidth : 0)),
        { message: `the picture of ${name} has loaded`, timeout: 10_000 },
      ).toBeGreaterThan(0);
    });
  }

  /** Asserts each brand option shows the count given for it. */
  async verifyBrandCounts(counts: { name: string; count: number }[]): Promise<void> {
    await test.step(`Verify the counts of ${counts.length} brands`, async () => {
      for (const { name, count } of counts) {
        await expect(this.brandFilter(name)).toHaveAccessibleName(`${name} ${count}`);
      }
    });
  }

  /** Asserts each type option shows the count given for it. */
  async verifyTypeCounts(counts: { name: string; count: number }[]): Promise<void> {
    await test.step(`Verify the counts of ${counts.length} types`, async () => {
      for (const { name, count } of counts) {
        await expect(this.typeFilter(name)).toHaveAccessibleName(`${name} ${count}`);
      }
    });
  }

  /**
   * Follows a filter option and waits until the catalog shows its result: the address is the
   * option's link and the filters have been rendered again for it (the option's selected state
   * flipped). Without that wait, a check could pass on the page before the choice.
   */
  private async chooseFilter(option: Locator): Promise<void> {
    const href = await option.getAttribute('href');
    if (!href) throw new Error('The filter option has no link');
    const wasSelected = await option.evaluate(element => element.classList.contains('active'));
    await option.click();
    await expect(this.page).toHaveURL(href);
    // Selection shows only as the "active" class; no attribute or role exposes it.
    await expect(option).toHaveClass(wasSelected ? /^(?!.*\bactive\b)/ : /\bactive\b/);
  }

  /** Reorders the products on the current page. The choice is kept in localStorage across pages. */
  async sortBy(option: SortOption): Promise<void> {
    await test.step(`Sort products by ${option}`, async () => {
      await this.sortCombobox.click();
      await this.sortListbox.getByRole('option', { name: option, exact: true }).click();
    });
  }

  /** Asserts the sort control shows this option as the chosen one. */
  async verifySortOrder(option: SortOption): Promise<void> {
    await test.step(`Verify the sort control shows ${option}`, async () => {
      await expect(this.sortCombobox).toHaveAccessibleName(`${HomePage.TEXTS.sortLabel} ${option}`);
    });
  }

  /** Asserts the current page shows exactly these product names, in this order. */
  async verifyProductOrder(names: string[]): Promise<void> {
    await test.step(`Verify the page shows ${names.length} products in the expected order`, async () => {
      await expect(this.productNames).toHaveText(names);
    });
  }

  /** Asserts every product on the current page costs at least this much. */
  async verifyEveryPriceAtLeast(minimum: number): Promise<void> {
    await test.step(`Verify every product on the page costs at least $${minimum}`, async () => {
      await expect(this.productPrices, 'the page lists products').not.toHaveCount(0);
      await expect.poll(
        async () => Math.min(...parsePrices(await this.productPrices.allTextContents())),
        { message: `the cheapest product on the page costs at least $${minimum}`, timeout: 5_000 },
      ).toBeGreaterThanOrEqual(minimum);
    });
  }

  /** Asserts the count above the grid reads this many products: "1 product", "101 products". */
  async verifyProductCount(count: number, message?: string): Promise<void> {
    await test.step(`Verify the catalog counts ${count} products`, async () => {
      const word = count === 1 ? HomePage.TEXTS.productCount.one : HomePage.TEXTS.productCount.other;
      await expect(this.productCount, message).toHaveText(`${count} ${word}`);
    });
  }

  /** The number of matching products the catalog shows above the grid ("101 products" is 101). */
  async productTotal(): Promise<number> {
    return test.step('Read the number of matching products', async () => {
      const text = await this.productCount.textContent();
      const total = Number(text?.match(HomePage.PRODUCT_COUNT_PATTERN)?.[1]);
      if (!Number.isInteger(total)) throw new Error(`"${text}" is not a product count`);
      return total;
    });
  }

  /** The highest price among the products on the current page. */
  async highestPrice(): Promise<number> {
    return test.step('Read the highest price on the page', async () =>
      Math.max(...parsePrices(await this.productPrices.allTextContents())),
    );
  }
}

/** The amounts of prices as the catalog shows them ("$1,299.99" is 1299.99). */
function parsePrices(texts: string[]): number[] {
  return texts.map(text => {
    const amount = Number(text.replace(/[$,\s]/g, ''));
    if (Number.isNaN(amount)) throw new Error(`"${text}" is not a price`);
    return amount;
  });
}

/** Matches a filter option's accessible name: its label, a space, then the live count. */
function filterOptionName(label: string): RegExp {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${escaped} \\d+$`);
}
