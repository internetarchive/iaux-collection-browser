import { aTimeout, expect, fixture } from '@open-wc/testing';
import { html } from 'lit';
import sinon from 'sinon';
import type { TileDispatcher } from '../../src/tiles/tile-dispatcher';

import '../../src/tiles/tile-dispatcher';
import { TrackingResizeObserver } from '../mocks/tracking-resize-observer';
import type { ItemTile } from '../../src/tiles/grid/item-tile';
import { TileHoverPane } from '../../src/tiles/hover/tile-hover-pane';
import type { HoverPaneProperties } from '../../src/tiles/hover/hover-pane-controller';

describe('Tile Dispatcher', () => {
  it('should render item-tile for grid mode by default', async () => {
    const el = await fixture<TileDispatcher>(html`
      <tile-dispatcher
        .tileDisplayMode=${'grid'}
        .model=${{ mediatype: 'texts' }}
      >
      </tile-dispatcher>
    `);

    const itemTile = el.shadowRoot?.querySelector('item-tile');
    expect(itemTile).to.exist;
  });

  it('should render collection-tile for grid mode and collection mediatype', async () => {
    const el = await fixture<TileDispatcher>(html`
      <tile-dispatcher
        .tileDisplayMode=${'grid'}
        .model=${{ mediatype: 'collection' }}
      >
      </tile-dispatcher>
    `);

    const collectionTile = el.shadowRoot?.querySelector('collection-tile');
    expect(collectionTile).to.exist;
  });

  it('should render account-tile for grid mode and account mediatype', async () => {
    const el = await fixture<TileDispatcher>(html`
      <tile-dispatcher
        .tileDisplayMode=${'grid'}
        .model=${{ mediatype: 'account' }}
      >
      </tile-dispatcher>
    `);

    const accountTile = el.shadowRoot?.querySelector('account-tile');
    expect(accountTile).to.exist;
  });

  it('should render search-tile for grid mode and search mediatype', async () => {
    const el = await fixture<TileDispatcher>(html`
      <tile-dispatcher
        .tileDisplayMode=${'grid'}
        .model=${{ mediatype: 'search' }}
      >
      </tile-dispatcher>
    `);

    const searchTile = el.shadowRoot?.querySelector('search-tile');
    expect(searchTile).to.exist;
  });

  it('should render tile-list for extended list mode', async () => {
    const el = await fixture<TileDispatcher>(html`
      <tile-dispatcher .tileDisplayMode=${'list-detail'} .model=${{}}>
      </tile-dispatcher>
    `);

    const listTile = el.shadowRoot?.querySelector('tile-list');
    expect(listTile).to.exist;
  });

  it('should render tile-list-compact for compact list mode', async () => {
    const el = await fixture<TileDispatcher>(html`
      <tile-dispatcher .tileDisplayMode=${'list-compact'} .model=${{}}>
      </tile-dispatcher>
    `);

    const compactListTile = el.shadowRoot?.querySelector('tile-list-compact');
    expect(compactListTile).to.exist;
  });

  it('should open item in new tab when right-clicked in manage mode', async () => {
    const oldWindowOpen = window.open;
    const spy = sinon.spy();
    window.open = spy;

    const el = await fixture<TileDispatcher>(html`
      <tile-dispatcher
        isManageView
        .model=${{ identifier: 'foo', href: '/foo' }}
        .baseNavigationUrl=${''}
      >
      </tile-dispatcher>
    `);

    const tileLink = el.shadowRoot?.querySelector(
      'a[href]',
    ) as HTMLAnchorElement;
    expect(tileLink).to.exist;

    tileLink.dispatchEvent(new Event('contextmenu'));
    await el.updateComplete;

    expect(spy.callCount).to.equal(1);
    expect(spy.args[0][0]).to.equal('/foo');
    expect(spy.args[0][1]).to.equal('_blank');

    window.open = oldWindowOpen;
  });

  it('should use model href as link href', async () => {
    const el = await fixture<TileDispatcher>(html`
      <tile-dispatcher
        .model=${{
          identifier: 'foo',
          href: 'https://web.archive.org/web/20180613065659/http://www.sankei.com/',
        }}
        .baseNavigationUrl=${''}
      ></tile-dispatcher>
    `);

    const tileLink = el.shadowRoot?.querySelector(
      'a[href]',
    ) as HTMLAnchorElement;
    expect(tileLink).to.exist;
    expect(tileLink.getAttribute('href')).to.equal(
      'https://web.archive.org/web/20180613065659/http://www.sankei.com/',
    );
  });

  it('should toggle model checked state when manage check clicked', async () => {
    const el = await fixture<TileDispatcher>(html`
      <tile-dispatcher
        isManageView
        .model=${{ identifier: 'foo', href: '/foo' }}
        .tileDisplayMode=${'grid'}
      ></tile-dispatcher>
    `);

    const manageCheck = el.shadowRoot?.querySelector(
      '.manage-check > input[type="checkbox"]',
    ) as HTMLButtonElement;

    manageCheck.click();
    await el.updateComplete;
    expect(el.model?.checked).to.be.true;

    manageCheck.click();
    await el.updateComplete;
    expect(el.model?.checked).to.be.false;
  });

  it('should return hover pane props', async () => {
    const el = await fixture<TileDispatcher>(html`
      <tile-dispatcher .model=${{ identifier: 'foo' }}> </tile-dispatcher>
    `);

    expect(el.getHoverPaneProps()).to.satisfy(
      (props: HoverPaneProperties) => props?.model?.identifier === 'foo',
    );
  });

  it('should focus the tile link when requested', async () => {
    const el = await fixture<TileDispatcher>(html`
      <tile-dispatcher .tileDisplayMode=${'grid'}> </tile-dispatcher>
    `);

    const tileLink = el.shadowRoot?.querySelector(
      '.tile-link',
    ) as HTMLAnchorElement;
    expect(tileLink).to.exist;

    const spyFocus = sinon.spy(tileLink, 'focus');
    el.acquireFocus();
    expect(spyFocus.callCount).to.equal(1);
  });

  it('should blur the tile link when requested', async () => {
    const el = await fixture<TileDispatcher>(html`
      <tile-dispatcher .tileDisplayMode=${'grid'}> </tile-dispatcher>
    `);

    const tileLink = el.shadowRoot?.querySelector(
      '.tile-link',
    ) as HTMLAnchorElement;
    expect(tileLink).to.exist;

    const spyBlur = sinon.spy(tileLink, 'blur');
    el.releaseFocus();
    expect(spyBlur.callCount).to.equal(1);
  });

  describe('Hover pane info button behavior', () => {
    let oldMatchMedia: typeof window.matchMedia;

    before(() => {
      oldMatchMedia = window.matchMedia;
      // Pretend that there is no hover-capable input device
      window.matchMedia = () => ({ matches: false }) as MediaQueryList;
    });

    after(() => {
      window.matchMedia = oldMatchMedia;
    });

    it('should toggle hover pane when tile info button is pressed', async () => {
      const el = await fixture<TileDispatcher>(html`
        <tile-dispatcher
          .tileDisplayMode=${'grid'}
          .model=${{ mediatype: 'texts' }}
          .enableHoverPane=${true}
        >
        </tile-dispatcher>
      `);

      const itemTile = el.shadowRoot?.querySelector('item-tile') as ItemTile;
      expect(itemTile).to.exist;

      const infoButton = itemTile.shadowRoot?.querySelector(
        '.info-button',
      ) as HTMLButtonElement;
      expect(infoButton).to.exist;

      infoButton.click();
      await aTimeout(500);
      await el.updateComplete;
      expect(el.getHoverPane()).to.be.instanceOf(TileHoverPane);

      infoButton.click();
      await aTimeout(500);
      await el.updateComplete;
      expect(el.getHoverPane()).not.to.exist;
    });

    it('should not show info button when hover pane is not enabled', async () => {
      const el = await fixture<TileDispatcher>(html`
        <tile-dispatcher
          .tileDisplayMode=${'grid'}
          .model=${{ mediatype: 'texts' }}
          .enableHoverPane=${false}
        >
        </tile-dispatcher>
      `);

      const itemTile = el.shadowRoot?.querySelector('item-tile') as ItemTile;
      expect(itemTile).to.exist;

      const infoButton = itemTile.shadowRoot?.querySelector('.info-button');
      expect(infoButton).to.not.exist;
    });
  });

  describe('Accessibility', () => {
    it('should have proper aria-label on tile link', async () => {
      const el = await fixture<TileDispatcher>(html`
        <tile-dispatcher
          .tileDisplayMode=${'grid'}
          .model=${{
            title: 'Example Title',
            mediatype: 'texts',
          }}
        >
        </tile-dispatcher>
      `);

      const tileLink = el.shadowRoot?.querySelector(
        '.tile-link',
      ) as HTMLAnchorElement;
      expect(tileLink).to.exist;
      expect(tileLink.getAttribute('aria-label')).to.equal('Example Title');
    });

    it('should fallback to untitled aria-label on tile link when no title', async () => {
      const el = await fixture<TileDispatcher>(html`
        <tile-dispatcher
          .tileDisplayMode=${'grid'}
          .model=${{
            mediatype: 'texts',
          }}
        >
        </tile-dispatcher>
      `);

      const tileLink = el.shadowRoot?.querySelector(
        '.tile-link',
      ) as HTMLAnchorElement;
      expect(tileLink).to.exist;
      expect(tileLink.getAttribute('aria-label')).to.equal('Untitled item');
    });

    it('should have no accessibility violations in grid mode', async () => {
      const el = await fixture<TileDispatcher>(html`
        <tile-dispatcher
          .tileDisplayMode=${'grid'}
          .model=${{
            title: 'Example Title',
            mediatype: 'texts',
          }}
        >
        </tile-dispatcher>
      `);

      await expect(el).to.be.accessible();
    });

    it('should have no accessibility violations in list mode', async () => {
      const el = await fixture<TileDispatcher>(html`
        <tile-dispatcher
          .tileDisplayMode=${'list-detail'}
          .model=${{ mediatype: 'texts' }}
        >
        </tile-dispatcher>
      `);

      await expect(el).to.be.accessible();
    });
  });

  describe('when removed from the page', () => {
    const tileFixture = (resizeObserver: TrackingResizeObserver) =>
      fixture<TileDispatcher>(html`
        <tile-dispatcher
          .resizeObserver=${resizeObserver}
          .tileDisplayMode=${'grid'}
          .model=${{ mediatype: 'texts' }}
        >
        </tile-dispatcher>
      `);

    it('disconnects its controllers, and reconnects them when re-attached', async () => {
      const el = await tileFixture(new TrackingResizeObserver());
      const hostConnected = sinon.spy();
      const hostDisconnected = sinon.spy();
      el.addController({ hostConnected, hostDisconnected });
      hostConnected.resetHistory();
      const parent = el.parentElement as HTMLElement;

      el.remove();
      expect(hostDisconnected.callCount).to.equal(1);

      parent.appendChild(el);
      expect(hostConnected.callCount).to.equal(1);
    });

    it('stops resize observation, and resumes it when re-attached', async () => {
      const resizeObserver = new TrackingResizeObserver();
      const el = await tileFixture(resizeObserver);
      const parent = el.parentElement as HTMLElement;
      expect(resizeObserver.handlers.has(el)).to.be.true;

      el.remove();
      expect(resizeObserver.handlers.has(el)).to.be.false;

      parent.appendChild(el);
      expect(resizeObserver.handlers.has(el)).to.be.true;
    });

    it('does not observe an observer assigned while detached until re-attached', async () => {
      const el = await tileFixture(new TrackingResizeObserver());
      const parent = el.parentElement as HTMLElement;
      el.remove();

      const resizeObserver = new TrackingResizeObserver();
      el.resizeObserver = resizeObserver;
      await el.updateComplete;
      expect(resizeObserver.handlers.has(el)).to.be.false;

      parent.appendChild(el);
      expect(resizeObserver.handlers.has(el)).to.be.true;
    });
  });
});
