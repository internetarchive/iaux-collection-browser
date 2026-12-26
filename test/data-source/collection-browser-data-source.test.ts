import { expect, fixture, waitUntil } from '@open-wc/testing';
import { html } from 'lit';
import sinon from 'sinon';
import {
  ItemHit,
  type SearchParams,
  type SearchResponse,
  type SearchServiceError,
  type SearchServiceInterface,
  SearchType,
} from '@internetarchive/search-service';
import type { Result } from '@internetarchive/result-type';
import { CollectionBrowserDataSource } from '../../src/data-source/collection-browser-data-source';
import { SortField, TileModel } from '../../src/models';
import type { CollectionBrowser } from '../../src/collection-browser';
import '../../src/collection-browser';
import { MockSearchService } from '../mocks/mock-search-service';
import { getMockSuccessWithYearHistogramAggs } from '../mocks/mock-search-responses';

const dataPage: TileModel[] = [
  new TileModel(
    new ItemHit({
      fields: {
        identifier: 'foo',
      },
    }),
  ),
  new TileModel(
    new ItemHit({
      fields: {
        identifier: 'bar',
      },
    }),
  ),
];

describe('Collection Browser Data Source', () => {
  let host: CollectionBrowser;

  beforeEach(async () => {
    host = await fixture<CollectionBrowser>(html`
      <collection-browser></collection-browser>
    `);
  });

  it('can add and retrieve data pages', () => {
    const dataSource = new CollectionBrowserDataSource(host);
    dataSource.addPage(1, dataPage);

    expect(Object.keys(dataSource.getAllPages()).length).to.equal(1);
    expect(dataSource.getPage(1).length).to.equal(2);
    expect(dataSource.getPage(1)[0].identifier).to.equal('foo');
    expect(dataSource.getPage(1)[1].identifier).to.equal('bar');
  });

  it('can add data split across multiple pages', () => {
    const dataSource = new CollectionBrowserDataSource(host, 3);
    const doubledDataPage = [...dataPage, ...dataPage];
    dataSource.addMultiplePages(1, doubledDataPage);

    expect(Object.keys(dataSource.getAllPages()).length).to.equal(2);
    expect(dataSource.getPage(1).length).to.equal(3);
    expect(dataSource.getPage(2).length).to.equal(1);
    expect(dataSource.getPage(1)[0].identifier).to.equal('foo');
    expect(dataSource.getPage(1)[1].identifier).to.equal('bar');
    expect(dataSource.getPage(1)[2].identifier).to.equal('foo');
    expect(dataSource.getPage(2)[0].identifier).to.equal('bar');
  });

  it('resets data when changing page size', () => {
    const dataSource = new CollectionBrowserDataSource(host);
    dataSource.addPage(1, dataPage);

    dataSource.setPageSize(100);
    expect(Object.keys(dataSource.getAllPages()).length).to.equal(0);
    expect(dataSource.getPageSize()).to.equal(100);
  });

  it('can be installed on the host', async () => {
    const dataSource = new CollectionBrowserDataSource(host);
    dataSource.addPage(1, dataPage);

    host.installDataSourceAndQueryState(dataSource, {
      searchType: SearchType.METADATA,
      sortDirection: null,
      selectedTitleFilter: null,
      selectedCreatorFilter: null,
      baseQuery: 'foobar',
    });

    await host.updateComplete;

    expect(host.dataSource).to.equal(dataSource);
    expect(host.baseQuery).to.equal('foobar');

    host.removeController(dataSource);
  });

  it('can suppress further fetches', async () => {
    host.searchService = new MockSearchService();

    const pageFetchSpy = sinon.spy();
    const dataSource = new CollectionBrowserDataSource(host);
    dataSource.fetchPage = pageFetchSpy;

    dataSource.addPage(1, dataPage);
    dataSource.setFetchesSuppressed(true);
    dataSource.handleQueryChange();

    expect(pageFetchSpy.callCount).to.equal(0);
  });

  it('can set its initial page batch size', async () => {
    host.searchService = new MockSearchService();

    const pageFetchSpy = sinon.spy();
    const dataSource = new CollectionBrowserDataSource(host);
    dataSource.setNumInitialPages(10);
    dataSource.fetchPage = pageFetchSpy;

    dataSource.handleQueryChange();

    // Uses specified number of initial pages
    expect(pageFetchSpy.args[0][1]).to.equal(10);
  });

  it('refreshes prefix filter counts', () => {
    const dataSource = new CollectionBrowserDataSource(host);
    dataSource.addPage(1, dataPage);

    dataSource.prefixFilterCountMap = {
      title: {
        X: 10,
      },
    };

    dataSource.refreshLetterCounts();
    expect(dataSource.prefixFilterCountMap).to.deep.equal({});
  });

  describe('empty FTS query in collection falls back to metadata search', () => {
    it('allows search with empty query and FTS in a collection', async () => {
      const searchService = new MockSearchService();
      host.searchService = searchService;
      host.withinCollection = 'test-collection';
      host.searchType = SearchType.FULLTEXT;
      host.baseQuery = '';
      await host.updateComplete;

      const dataSource = new CollectionBrowserDataSource(host);
      host.addController(dataSource);
      expect(dataSource.canPerformSearch).to.be.true;
      host.removeController(dataSource);
    });

    it('uses metadata search type for fetch when FTS query is empty in a collection', async () => {
      const searchService = new MockSearchService();
      host.searchService = searchService;
      host.withinCollection = 'test-collection';
      host.searchType = SearchType.FULLTEXT;
      host.baseQuery = '';
      await host.updateComplete;

      const dataSource = new CollectionBrowserDataSource(host);
      host.addController(dataSource);
      await dataSource.fetchPage(1);

      expect(searchService.searchType).to.equal(SearchType.METADATA);
      host.removeController(dataSource);
    });

    it('uses FTS search type for fetch when FTS query is non-empty in a collection', async () => {
      const searchService = new MockSearchService();
      host.searchService = searchService;
      host.withinCollection = 'test-collection';
      host.searchType = SearchType.FULLTEXT;
      host.baseQuery = 'some query';
      await host.updateComplete;

      const dataSource = new CollectionBrowserDataSource(host);
      host.addController(dataSource);
      await dataSource.fetchPage(1);

      expect(searchService.searchType).to.equal(SearchType.FULLTEXT);
      host.removeController(dataSource);
    });

    it('does not allow search with empty FTS query outside a collection', async () => {
      const searchService = new MockSearchService();
      host.searchService = searchService;
      host.withinCollection = undefined;
      host.searchType = SearchType.FULLTEXT;
      host.baseQuery = '';
      await host.updateComplete;

      const dataSource = new CollectionBrowserDataSource(host);
      host.addController(dataSource);
      expect(dataSource.canPerformSearch).to.be.false;
      host.removeController(dataSource);
    });
  });

  describe('reusing facet counts across sort-only changes', () => {
    class SpySearchService implements SearchServiceInterface {
      calls: SearchParams[] = [];

      pendingFacets: Array<() => void> = [];

      deferFacets = false;

      nextResponse?: () => Result<SearchResponse, SearchServiceError>;

      async search(
        params: SearchParams,
      ): Promise<Result<SearchResponse, SearchServiceError>> {
        this.calls.push(params);
        if (this.deferFacets && !params.aggregations?.omit) {
          await new Promise<void>(resolve => {
            this.pendingFacets.push(resolve);
          });
        }
        return this.nextResponse
          ? this.nextResponse()
          : getMockSuccessWithYearHistogramAggs();
      }

      async itemDetails(): Promise<Result<SearchResponse, SearchServiceError>> {
        throw new Error('not implemented');
      }

      get hitCalls(): SearchParams[] {
        return this.calls.filter(c => c.aggregations?.omit === true);
      }

      get facetCalls(): SearchParams[] {
        return this.calls.filter(c => c.aggregations?.omit !== true);
      }

      resetCalls(): void {
        this.calls = [];
      }
    }

    async function setupDataSource(service: SearchServiceInterface) {
      const dataSource = new CollectionBrowserDataSource(host);
      host.searchService = service;
      host.facetLoadStrategy = 'eager';
      host.installDataSourceAndQueryState(dataSource, {
        searchType: SearchType.METADATA,
        baseQuery: 'books',
        selectedSort: SortField.alltimeview,
        sortDirection: 'desc',
        selectedTitleFilter: null,
        selectedCreatorFilter: null,
      });
      await host.updateComplete;
      await dataSource.initialSearchComplete;
      return dataSource;
    }

    it('makes only one hits request when only sort field or direction changes', async () => {
      const service = new SpySearchService();
      const dataSource = await setupDataSource(service);
      const initialAggs = dataSource.aggregations;
      const initialHistogram = dataSource.histogramAggregation;

      expect(service.hitCalls.length).to.equal(1);
      expect(service.facetCalls.length).to.equal(1);
      expect(Object.keys(initialAggs ?? {}).length).to.be.greaterThan(0);

      service.resetCalls();
      host.selectedSort = SortField.date;
      await host.updateComplete;
      await dataSource.initialSearchComplete;

      expect(service.calls.length).to.equal(1);
      expect(service.hitCalls.length).to.equal(1);
      expect(service.facetCalls.length).to.equal(0);
      expect(dataSource.aggregations).to.equal(initialAggs);
      expect(dataSource.histogramAggregation).to.equal(initialHistogram);

      service.resetCalls();
      host.sortDirection = 'asc';
      await host.updateComplete;
      await dataSource.initialSearchComplete;

      expect(service.calls.length).to.equal(1);
      expect(service.hitCalls.length).to.equal(1);
      expect(service.facetCalls.length).to.equal(0);
      expect(dataSource.aggregations).to.equal(initialAggs);

      host.removeController(dataSource);
    });

    it('keeps in-flight facet request alive when sort changes before facets arrive', async () => {
      const service = new SpySearchService();
      service.deferFacets = true;
      const dataSource = new CollectionBrowserDataSource(host);
      host.searchService = service;
      host.facetLoadStrategy = 'eager';
      host.installDataSourceAndQueryState(dataSource, {
        searchType: SearchType.METADATA,
        baseQuery: 'books',
        selectedSort: SortField.alltimeview,
        sortDirection: 'desc',
        selectedTitleFilter: null,
        selectedCreatorFilter: null,
      });
      await host.updateComplete;

      // Wait for async requestUID (crypto.subtle) and initial fetches to dispatch
      await waitUntil(
        () => service.facetCalls.length >= 1 && service.hitCalls.length >= 1,
      );
      expect(service.facetCalls.length).to.equal(1);
      expect(service.pendingFacets.length).to.equal(1);

      host.selectedSort = SortField.date;
      await host.updateComplete;
      await waitUntil(() => service.hitCalls.length >= 2);

      // Only the new hits call should have fired; no duplicate facet call
      expect(service.hitCalls.length).to.equal(2);
      expect(service.facetCalls.length).to.equal(1);

      service.pendingFacets.shift()?.();
      await dataSource.initialSearchComplete;

      expect(
        Object.keys(dataSource.aggregations ?? {}).length,
      ).to.be.greaterThan(0);
      host.removeController(dataSource);
    });

    it('refetches facets when query, filters, collection, internalFilters, or searchService change', async () => {
      const service = new SpySearchService();
      const dataSource = await setupDataSource(service);

      // Query change
      service.resetCalls();
      host.baseQuery = 'movies';
      await host.updateComplete;
      await dataSource.initialSearchComplete;
      expect(service.hitCalls.length).to.equal(1);
      expect(service.facetCalls.length).to.equal(1);

      // Selected facets change
      service.resetCalls();
      host.selectedFacets = {
        mediatype: { texts: { key: 'texts', count: 10, state: 'selected' } },
      };
      await host.updateComplete;
      await dataSource.initialSearchComplete;
      expect(service.hitCalls.length).to.equal(1);
      expect(service.facetCalls.length).to.equal(1);

      // Collection change
      service.resetCalls();
      host.withinCollection = 'americana';
      await host.updateComplete;
      await dataSource.initialSearchComplete;
      expect(service.hitCalls.length).to.equal(1);
      expect(service.facetCalls.length).to.equal(1);

      // Internal filters change
      service.resetCalls();
      host.internalFilters = {
        subject: { public: { key: 'public', count: 5, state: 'selected' } },
      };
      await dataSource.handleQueryChange();
      expect(service.hitCalls.length).to.equal(1);
      expect(service.facetCalls.length).to.equal(1);

      // Search service instance change
      const otherService = new SpySearchService();
      host.searchService = otherService;
      await dataSource.handleQueryChange();
      expect(otherService.hitCalls.length).to.equal(1);
      expect(otherService.facetCalls.length).to.equal(1);

      host.removeController(dataSource);
    });

    it('reuses facets when internalFilters has the same keys in a different order', async () => {
      const service = new SpySearchService();
      const dataSource = new CollectionBrowserDataSource(host);
      host.searchService = service;
      host.facetLoadStrategy = 'eager';
      host.installDataSourceAndQueryState(dataSource, {
        searchType: SearchType.METADATA,
        baseQuery: 'books',
        selectedSort: SortField.alltimeview,
        sortDirection: 'desc',
        selectedTitleFilter: null,
        selectedCreatorFilter: null,
      });
      host.internalFilters = {
        subject: { a: { key: 'a', count: 1, state: 'selected' } },
        mediatype: { texts: { key: 'texts', count: 2, state: 'selected' } },
      };
      await host.updateComplete;
      await dataSource.initialSearchComplete;

      service.resetCalls();
      host.internalFilters = {
        mediatype: { texts: { key: 'texts', count: 2, state: 'selected' } },
        subject: { a: { key: 'a', count: 1, state: 'selected' } },
      };
      host.selectedSort = SortField.date;
      await host.updateComplete;
      await dataSource.initialSearchComplete;

      expect(service.hitCalls.length).to.equal(1);
      expect(service.facetCalls.length).to.equal(0);

      host.removeController(dataSource);
    });

    it('reuses empty cached aggregations on sort-only changes', async () => {
      const service = new SpySearchService();
      service.nextResponse = () => {
        const res = getMockSuccessWithYearHistogramAggs();
        if (res.success) {
          res.success.response.aggregations = {};
        }
        return res;
      };
      const dataSource = await setupDataSource(service);
      expect(service.facetCalls.length).to.equal(1);

      service.resetCalls();
      host.selectedSort = SortField.date;
      await host.updateComplete;
      await dataSource.initialSearchComplete;

      expect(service.hitCalls.length).to.equal(1);
      expect(service.facetCalls.length).to.equal(0);

      host.removeController(dataSource);
    });
  });
});
