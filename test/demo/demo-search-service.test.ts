import { expect, fixture, waitUntil } from '@open-wc/testing';
import { html } from 'lit';
import {
  FilterConstraint,
  SearchType,
  type FilterMap,
  type SearchParams,
} from '@internetarchive/search-service';
import type { CollectionBrowser } from '../../src/collection-browser';
import '../../src/collection-browser';
import type { CollectionFacets } from '../../src/collection-facets';
import type { FacetRow } from '../../src/collection-facets/facet-row';
import type { MoreFacetsContent } from '../../src/collection-facets/more-facets-content';
import type { MoreFacetsScroller } from '../../src/collection-facets/more-facets-scroller';
import type { ModalManager } from '@internetarchive/modal-manager';
import '@internetarchive/modal-manager';
import type { ExtraFacetGroup } from '../../src/models';
import {
  DEMO_ITEMS,
  DemoSearchService,
} from '../../src/demo/demo-search-service';

const { INCLUDE, EXCLUDE, GREATER_OR_EQUAL, LESS_OR_EQUAL } = FilterConstraint;

async function search(params: Partial<SearchParams> = {}) {
  const result = await new DemoSearchService().search({
    query: '',
    ...params,
  } as SearchParams);
  return result.success!.response;
}

function titles(response: Awaited<ReturnType<typeof search>>): string[] {
  return response.results.map(hit => hit.title?.value ?? '');
}

/** An aggregation's buckets as `{ key: count }`. */
function counts(
  response: Awaited<ReturnType<typeof search>>,
  field: string,
): Record<string, number> {
  return Object.fromEntries(
    (
      response.aggregations?.[field]?.buckets as {
        key: string;
        doc_count: number;
      }[]
    ).map(b => [b.key, b.doc_count]),
  );
}

describe('DemoSearchService', () => {
  it('lists every item for no query and no filters', async () => {
    const response = await search();
    expect(response.totalResults).to.equal(DEMO_ITEMS.length);
  });

  it('matches every word of the query in the title', async () => {
    const response = await search({ query: 'Harbour  SONGS' });
    expect(titles(response)).to.deep.equal(['Harbour songs']);
  });

  it('filters by country, a field with no built-in facet group', async () => {
    const response = await search({
      filters: { country: { Canada: INCLUDE } },
    });
    expect(response.totalResults).to.equal(4);
    // Other groups count only the matches...
    expect(counts(response, 'language')).to.deep.equal({
      English: 3,
      French: 1,
    });
    // ...but the group's own selection doesn't narrow it, so the patron can
    // select another country too.
    expect(counts(response, 'country')).to.deep.equal({
      Canada: 4,
      Brazil: 3,
      Austria: 3,
      Kenya: 2,
    });
  });

  it('keeps a group whole as more of its values are selected', async () => {
    const response = await search({
      filters: { country: { Canada: INCLUDE, Brazil: INCLUDE } },
    });
    expect(response.totalResults).to.equal(7);
    expect(counts(response, 'country')).to.deep.equal({
      Canada: 4,
      Brazil: 3,
      Austria: 3,
      Kenya: 2,
    });
  });

  it('keeps a hidden value’s count in its own group', async () => {
    const response = await search({
      filters: { mediatype: { audio: EXCLUDE } },
    });
    expect(response.totalResults).to.equal(8);
    // As on archive.org: the hidden value is still listed, with its count,
    // so the patron can see what they're hiding and un-hide it...
    expect(counts(response, 'mediatype')).to.deep.equal({
      texts: 5,
      audio: 4,
      movies: 3,
    });
    // ...while the other groups count only what's left.
    expect(counts(response, 'country')).to.deep.equal({
      Canada: 3,
      Brazil: 2,
      Austria: 2,
      Kenya: 1,
    });
  });

  it('keeps a group whole when it has both a selected and a hidden value', async () => {
    const response = await search({
      filters: { country: { Canada: INCLUDE, Brazil: EXCLUDE } },
    });
    // Canada's items only...
    expect(response.totalResults).to.equal(4);
    // ...but Country drops both of its own filters to count itself.
    expect(counts(response, 'country')).to.deep.equal({
      Canada: 4,
      Brazil: 3,
      Austria: 3,
      Kenya: 2,
    });
  });

  it('narrows other groups by a selection, and widens them again as the selection grows', async () => {
    // A year can leave the Year group when a mediatype is selected...
    const textsOnly = await search({
      filters: { mediatype: { texts: INCLUDE } },
    });
    expect(Object.keys(counts(textsOnly, 'year'))).to.have.members([
      '1995',
      '1998',
      '2001',
      '2002',
      '2011',
    ]);

    // ...and come back when another mediatype is selected too, since values
    // in one group are alternatives (texts OR movies).
    const textsOrMovies = await search({
      filters: { mediatype: { texts: INCLUDE, movies: INCLUDE } },
    });
    expect(Object.keys(counts(textsOrMovies, 'year'))).to.have.members([
      '1995',
      '1998',
      '2001',
      '2002',
      '2011',
      '2013',
      '2016',
      '2019',
    ]);

    // Mediatype itself never changes, so the patron can keep adding to it.
    const whole = { texts: 5, audio: 4, movies: 3 };
    expect(counts(textsOnly, 'mediatype')).to.deep.equal(whole);
    expect(counts(textsOrMovies, 'mediatype')).to.deep.equal(whole);
  });

  it('never lists a value that would find nothing', async () => {
    const filterSets: FilterMap[] = [
      {},
      { country: { Kenya: INCLUDE } },
      { mediatype: { movies: INCLUDE }, language: { English: INCLUDE } },
      { country: { Canada: INCLUDE }, mediatype: { audio: EXCLUDE } },
      { year: { '2010': GREATER_OR_EQUAL, '2015': LESS_OR_EQUAL } },
    ];
    for (const filters of filterSets) {
      const response = await search({ filters });
      for (const field of ['mediatype', 'language', 'year', 'country']) {
        for (const [value, count] of Object.entries(counts(response, field))) {
          expect(
            count,
            `${field}: ${value} for ${JSON.stringify(filters)}`,
          ).to.be.greaterThan(0);
        }
      }
    }
  });

  it('takes any of several included values, and none of an excluded one', async () => {
    const response = await search({
      filters: {
        country: { Canada: INCLUDE, Kenya: INCLUDE },
        mediatype: { audio: EXCLUDE },
      },
    });
    expect(response.totalResults).to.equal(4);
    // Country counts every item that isn't audio, whatever its country.
    expect(counts(response, 'country')).to.deep.equal({
      Canada: 3,
      Brazil: 2,
      Austria: 2,
      Kenya: 1,
    });
  });

  it('filters by a year range, as the date picker sends it', async () => {
    const response = await search({
      filters: { year: { '2010': GREATER_OR_EQUAL, '2015': LESS_OR_EQUAL } },
    });
    expect(titles(response)).to.have.members([
      'Prairie weather notes',
      'City trams of the south',
      'Market day radio',
    ]);
    // The range doesn't narrow the Year group itself: every year is listed...
    expect(Object.keys(counts(response, 'year'))).to.have.length(12);
    // ...nor the date picker's histogram, so the patron can widen the range.
    const histogram = response.aggregations!.year_histogram;
    const bars = histogram.buckets as number[];
    expect(bars.reduce((sum, n) => sum + n, 0)).to.equal(12);
    // Other groups count only the items in the range.
    expect(counts(response, 'country')).to.deep.equal({
      Canada: 1,
      Brazil: 1,
      Kenya: 1,
    });
  });

  it('filters by a title’s first letter', async () => {
    const response = await search({ filters: { firstTitle: { V: INCLUDE } } });
    expect(titles(response)).to.deep.equal(['Vienna street sounds']);
  });

  it('pages through the matches', async () => {
    const response = await search({ rows: 5, page: 3 });
    expect(response.totalResults).to.equal(12);
    expect(response.results.map(hit => hit.identifier)).to.deep.equal([
      'demo-item-11',
      'demo-item-12',
    ]);
  });

  it('keeps the year histogram’s range as filters narrow its counts', async () => {
    const response = await search({
      filters: { country: { Kenya: INCLUDE } },
    });
    const histogram = response.aggregations!.year_histogram;
    expect(histogram.first_bucket_key).to.equal(1995);
    expect(histogram.last_bucket_key).to.equal(2019);
    const buckets = histogram.buckets as number[];
    expect(buckets.reduce((sum, n) => sum + n, 0)).to.equal(2);
    expect(buckets[2002 - 1995]).to.equal(1);
  });
});

describe('the demo, on demo data', () => {
  const country: ExtraFacetGroup = {
    key: 'country',
    title: 'Country',
    pluralTitle: 'Countries',
    after: 'language',
  };

  afterEach(() => {
    window.history.replaceState({}, '', window.location.pathname);
  });

  /**
   * Renders the demo as QA runs it, on a URL with these filter params (e.g.
   * `['and[]', 'country:"Canada"']`), and waits for this many results.
   */
  async function renderDemo(
    params: [string, string][],
    totalResults: number,
    { modalManager }: { modalManager?: ModalManager } = {},
  ) {
    const url = new URL(window.location.href);
    url.search = '';
    for (const [name, value] of params) url.searchParams.append(name, value);
    window.history.replaceState({}, '', url);

    const el = await fixture<CollectionBrowser>(
      html`<collection-browser
        .searchService=${new DemoSearchService()}
        .searchType=${SearchType.METADATA}
        .extraFacetGroups=${[country]}
        .modalManager=${modalManager}
        allowFilterOnlySearch
      ></collection-browser>`,
    );
    await waitUntil(
      () => el.dataSource.totalResults === totalResults,
      `never listed the ${totalResults} results`,
    );
    const facets = el.shadowRoot?.querySelector(
      'collection-facets',
    ) as CollectionFacets;
    return { el, facets };
  }

  /** Every element's text, through shadow roots. */
  function deepText(root: Node): string {
    return [...(root as ParentNode).querySelectorAll('*')]
      .map(n =>
        n.shadowRoot
          ? deepText(n.shadowRoot)
          : n.children.length
            ? ''
            : (n.textContent ?? ''),
      )
      .join(' ');
  }

  /** The first element matching a selector, looking through shadow roots. */
  function deepQuery<T extends Element>(
    root: ParentNode,
    selector: string,
  ): T | undefined {
    const found = root.querySelector<T>(selector);
    if (found) return found;
    for (const node of root.querySelectorAll('*')) {
      const inner = node.shadowRoot && deepQuery<T>(node.shadowRoot, selector);
      if (inner) return inner;
    }
    return undefined;
  }

  /** A sidebar group's rows, once they've rendered. */
  async function rowsOf(
    facets: CollectionFacets,
    group: string,
  ): Promise<FacetRow[]> {
    let rows: FacetRow[] = [];
    await waitUntil(() => {
      rows = [
        ...(deepQuery(
          facets.shadowRoot!,
          `[data-testid="facets-on-${group}"]`,
        )?.querySelectorAll<FacetRow>('facet-row') ?? []),
      ];
      return rows.length;
    }, `the ${group} group never showed`);
    return rows;
  }

  function bucketsOf(rows: FacetRow[]) {
    return rows.map(row => {
      const { key, count, state } = row.bucket!;
      return { key, count, state };
    });
  }

  it('lists a country’s items from the URL alone, with its group in the sidebar', async () => {
    const { facets } = await renderDemo([['and[]', 'country:"Brazil"']], 3);
    await waitUntil(
      () => facets?.shadowRoot?.textContent?.includes('Country'),
      'the Country group never showed',
    );
  });

  it('still offers the other countries once one is selected', async () => {
    const { facets } = await renderDemo([['and[]', 'country:"Canada"']], 4);
    await waitUntil(
      () => /Brazil/.test(deepText(facets.shadowRoot!)),
      'Brazil was no longer offered after selecting Canada',
    );
    const text = deepText(facets.shadowRoot!);
    for (const other of ['Canada', 'Austria', 'Kenya']) {
      expect(text).to.include(other);
    }
  });

  it('adds a second country from the sidebar, widening the results', async () => {
    const { el, facets } = await renderDemo([['and[]', 'country:"Canada"']], 4);
    const brazil = (await rowsOf(facets, 'country')).find(
      row => row.bucket?.key === 'Brazil',
    );
    expect(brazil, 'Brazil row').to.exist;
    brazil!
      .shadowRoot!.querySelector<HTMLInputElement>('.select-facet-checkbox')!
      .click();

    // Canada OR Brazil.
    await waitUntil(
      () => el.dataSource.totalResults === 7,
      'never listed the 7 items from Canada and Brazil',
    );
    const filters = new URL(window.location.href).searchParams.getAll('and[]');
    expect(filters).to.include.members([
      'country:"Canada"',
      'country:"Brazil"',
    ]);
  });

  it('keeps a hidden country in its group, marked hidden, with its count', async () => {
    const { facets } = await renderDemo([['not[]', 'country:"Brazil"']], 9);
    const rows = bucketsOf(await rowsOf(facets, 'country'));
    expect(rows).to.deep.include({ key: 'Brazil', count: 3, state: 'hidden' });
    expect(rows).to.deep.include({ key: 'Canada', count: 4, state: 'none' });
  });

  it('keeps every year, and the whole histogram, while a year range is set', async () => {
    const { el, facets } = await renderDemo(
      [['and[]', 'year:[2010 TO 2015]']],
      3,
    );
    // Years outside the range are still offered (the sidebar shows the newest 6)...
    const years = bucketsOf(await rowsOf(facets, 'year')).map(b => b.key);
    expect(years).to.include.members(['2016', '2019']);
    // ...and the date picker gets every item's year, not just the range's.
    const bars = el.dataSource.histogramAggregation?.buckets as number[];
    expect(bars.reduce((sum, n) => sum + n, 0)).to.equal(DEMO_ITEMS.length);
  });

  it('loads the "More…" dialog on a search by filters alone', async () => {
    const modalManager = await fixture<ModalManager>(
      html`<modal-manager></modal-manager>`,
    );
    // English leaves 6 items in 6 different years: enough for "More…".
    const { facets } = await renderDemo([['and[]', 'language:"English"']], 6, {
      modalManager,
    });
    await rowsOf(facets, 'year');
    const moreLink = deepQuery<HTMLButtonElement>(
      deepQuery(
        facets.shadowRoot!,
        '[data-testid="facet-group-content-year"]',
      ) ?? facets.shadowRoot!,
      '.more-link',
    );
    expect(moreLink, 'More… link on Year').to.exist;
    moreLink!.click();

    let dialog: MoreFacetsContent | undefined;
    await waitUntil(() => {
      dialog = deepQuery<MoreFacetsContent>(
        modalManager.shadowRoot!,
        'more-facets-content',
      );
      return dialog && !dialog.facetsLoading;
    }, 'the dialog never finished loading');

    expect(
      !!dialog!.shadowRoot?.querySelector('.load-error'),
      'the dialog said it could not load',
    ).to.be.false;
    const scroller = dialog!.shadowRoot?.querySelector(
      'more-facets-scroller',
    ) as MoreFacetsScroller;
    expect(scroller.buckets.map(b => b.key)).to.have.members([
      '1998',
      '2002',
      '2004',
      '2014',
      '2016',
      '2019',
    ]);
  });
});
