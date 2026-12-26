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
import { TileModel } from '../../src/models';
import type { CollectionBrowser } from '../../src/collection-browser';
import '../../src/collection-browser';
import { MockSearchService } from '../mocks/mock-search-service';
import { getMockSuccessSingleResult } from '../mocks/mock-search-responses';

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

  describe('aborting superseded searches', () => {
    interface DeferredCall {
      params: SearchParams & { signal?: AbortSignal };
      resolve: (res: Result<SearchResponse, SearchServiceError>) => void;
    }

    function makeResultWithId(
      identifier: string,
    ): Result<SearchResponse, SearchServiceError> {
      const base = getMockSuccessSingleResult();
      if (base.success) {
        base.success.response.results = [
          new ItemHit({ fields: { identifier } }),
        ];
      }
      return base;
    }

    class DeferredSearchService implements SearchServiceInterface {
      calls: DeferredCall[] = [];

      async search(
        params: SearchParams & { signal?: AbortSignal },
      ): Promise<Result<SearchResponse, SearchServiceError>> {
        return new Promise(resolve => {
          this.calls.push({ params, resolve });
        });
      }

      async itemDetails(): Promise<Result<SearchResponse, SearchServiceError>> {
        throw new Error('not implemented');
      }

      get hitCalls(): DeferredCall[] {
        return this.calls.filter(c => c.params.aggregations?.omit === true);
      }

      get facetCalls(): DeferredCall[] {
        return this.calls.filter(c => c.params.aggregations?.omit !== true);
      }
    }

    it('aborts superseded queries and ignores out-of-order A -> B -> A responses without showing errors', async () => {
      const service = new DeferredSearchService();
      const errorSpy = sinon.spy();
      host.addEventListener('search-error', errorSpy);
      host.searchService = service;
      host.facetLoadStrategy = 'off';

      const dataSource = new CollectionBrowserDataSource(host);
      host.installDataSourceAndQueryState(dataSource, {
        searchType: SearchType.METADATA,
        baseQuery: 'alpha',
        sortDirection: null,
        selectedTitleFilter: null,
        selectedCreatorFilter: null,
      });
      await host.updateComplete;
      await waitUntil(() => service.hitCalls.length >= 1);
      const firstA = service.hitCalls[0];

      // A -> B: first A must be aborted
      host.baseQuery = 'beta';
      await host.updateComplete;
      await waitUntil(() => service.hitCalls.length >= 2);
      const callB = service.hitCalls[1];
      expect(firstA.params.signal?.aborted).to.be.true;
      expect(callB.params.signal?.aborted).to.be.false;

      // B -> A: B must be aborted, second A stays active
      host.baseQuery = 'alpha';
      await host.updateComplete;
      await waitUntil(() => service.hitCalls.length >= 3);
      const secondA = service.hitCalls[2];
      expect(callB.params.signal?.aborted).to.be.true;
      expect(secondA.params.signal?.aborted).to.be.false;

      // Out-of-order: second A resolves first with the authoritative result
      secondA.resolve(makeResultWithId('authoritative-a'));
      await dataSource.initialSearchComplete;
      expect(dataSource.getPage(1)[0].identifier).to.equal('authoritative-a');

      // Stale first A and B resolve late (one as abort error, one as stale success)
      firstA.resolve({
        error: {
          name: 'SearchService.Aborted',
          message: 'aborted',
          type: 'SearchService.Aborted',
        } as unknown as SearchServiceError,
      });
      callB.resolve(makeResultWithId('stale-b'));
      await new Promise(r => {
        setTimeout(r, 0);
      });

      expect(dataSource.getPage(1)[0].identifier).to.equal('authoritative-a');
      expect(dataSource.queryErrorMessage).to.be.undefined;
      expect(errorSpy.callCount).to.equal(0);

      host.removeController(dataSource);
    });

    it('never surfaces an aborted response as a user-facing error', async () => {
      const service = new DeferredSearchService();
      const errorSpy = sinon.spy();
      const loadingSpy = sinon.spy(host, 'setSearchResultsLoading');
      host.addEventListener('search-error', errorSpy);
      host.searchService = service;
      host.facetLoadStrategy = 'off';

      const dataSource = new CollectionBrowserDataSource(host);
      host.installDataSourceAndQueryState(dataSource, {
        searchType: SearchType.METADATA,
        baseQuery: 'alpha',
        sortDirection: null,
        selectedTitleFilter: null,
        selectedCreatorFilter: null,
      });
      await host.updateComplete;
      await waitUntil(() => service.hitCalls.length >= 1);
      const callA = service.hitCalls[0];

      // Even if a backend returns an AbortError without local controller.abort()
      callA.resolve({
        error: {
          name: 'AbortError',
          message: 'The user aborted a request.',
          type: 'SearchService.NetworkError',
        } as unknown as SearchServiceError,
      });
      await dataSource.initialSearchComplete;

      expect(dataSource.queryErrorMessage).to.be.undefined;
      expect(loadingSpy.lastCall.args[0]).to.be.false;
      expect(errorSpy.callCount).to.equal(0);

      host.removeController(dataSource);
    });

    it('clears facetsLoading when a facet request returns an abort error', async () => {
      const service = new DeferredSearchService();
      const facetsLoadingSpy = sinon.spy(host, 'setFacetsLoading');
      host.searchService = service;
      host.facetLoadStrategy = 'eager';

      const dataSource = new CollectionBrowserDataSource(host);
      host.installDataSourceAndQueryState(dataSource, {
        searchType: SearchType.METADATA,
        baseQuery: 'alpha',
        sortDirection: null,
        selectedTitleFilter: null,
        selectedCreatorFilter: null,
      });
      await host.updateComplete;
      await waitUntil(
        () => service.hitCalls.length >= 1 && service.facetCalls.length >= 1,
      );

      service.hitCalls[0].resolve(makeResultWithId('item-1'));
      service.facetCalls[0].resolve({
        error: {
          name: 'SearchService.Aborted',
          message: 'aborted',
          type: 'SearchService.Aborted',
        } as unknown as SearchServiceError,
      });
      await dataSource.initialSearchComplete;

      expect(facetsLoadingSpy.lastCall.args[0]).to.be.false;

      host.removeController(dataSource);
    });
  });
});
