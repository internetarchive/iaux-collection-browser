import {
  css,
  html,
  LitElement,
  CSSResultGroup,
  nothing,
  TemplateResult,
} from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { choose } from 'lit/directives/choose.js';
import { localized, msg } from '@lit/localize';

import emptyQueryIcon from './assets/img/icons/empty-query';
import nullResultIcon from './assets/img/icons/null-result';

export type PlaceholderType =
  | 'empty-query'
  | 'empty-collection'
  | 'no-results'
  | 'query-error'
  | 'collection-error'
  | null;
@customElement('empty-placeholder')
@localized()
export class EmptyPlaceholder extends LitElement {
  private static get MESSAGE_EMPTY_QUERY() {
    return msg(
      'To begin searching, enter a search term in the box above and hit "Go".',
    );
  }

  private static get MESSAGE_NO_SEARCH_RESULTS() {
    return msg(
      'Your search did not match any items in the Archive. Try different keywords or a more general search.',
    );
  }

  private static get MESSAGE_NO_COLLECTION_RESULTS() {
    return msg(
      'Your search did not match any items in this collection. Try different keywords or a more general search.',
    );
  }

  private static get MESSAGE_NO_VIEWABLE_MEMBERS() {
    return msg('This collection contains no viewable items.');
  }

  private static get MESSAGE_QUERY_ERROR() {
    // prettier-ignore
    return msg(
    html`The search engine encountered an error, which might be related to your
      search query.
      <a
        href="https://help.archive.org/help/search-building-powerful-complex-queries/"
      >
        Tips for constructing search queries.
      </a> `,
    );
  }

  private static get MESSAGE_COLLECTION_ERROR() {
    return msg(
      'The search engine encountered an error while loading this collection.',
    );
  }

  private static get MESSAGE_SERVICE_ERROR() {
    return msg('Search is having trouble right now.');
  }

  private static get MESSAGE_SERVICE_ERROR_DETAIL() {
    return msg('This is a problem on our end, not with your search.');
  }

  private static get LABEL_RETRY() {
    return msg('Try again');
  }

  private static get QUERY_ERROR_DETAILS_MESSAGE() {
    return msg('Error details:');
  }

  @property({ type: String }) placeholderType: PlaceholderType = null;

  @property({ type: Boolean }) isMobileView?: false;

  @property({ type: Boolean }) isCollection?: false;

  @property({ type: String }) detailMessage?: string = '';

  @property({ type: Boolean }) serviceFailure = false;

  render() {
    return this.placeholderType ? html`${this.placeholderTemplate}` : nothing;
  }

  private get placeholderTemplate(): TemplateResult {
    return html`
      <div
        class="placeholder ${this.placeholderType} ${this.isMobileView
          ? 'mobile'
          : 'desktop'}"
      >
        ${choose(this.placeholderType, [
          ['empty-query', () => this.emptyQueryTemplate],
          ['empty-collection', () => this.emptyCollectionTemplate],
          ['no-results', () => this.noResultsTemplate],
          ['query-error', () => this.queryErrorTemplate],
          ['collection-error', () => this.collectionErrorTemplate],
        ])}
      </div>
    `;
  }

  private get emptyQueryTemplate(): TemplateResult {
    // Added data-testid for Playwright testing
    return html`
      <h2 class="title" data-testid="empty-query-text-msg">
        ${EmptyPlaceholder.MESSAGE_EMPTY_QUERY}
      </h2>
      <div>${emptyQueryIcon}</div>
    `;
  }

  private get emptyCollectionTemplate(): TemplateResult {
    // Added data-testid for Playwright testing
    return html`
      <h2 class="title" data-testid="empty-collection-text-msg">
        ${EmptyPlaceholder.MESSAGE_NO_VIEWABLE_MEMBERS}
      </h2>
      <div>${nullResultIcon}</div>
    `;
  }

  private get noResultsTemplate(): TemplateResult {
    // Added data-testid for Playwright testing
    return html`
      <h2 class="title" data-testid="empty-results-text-msg">
        ${this.isCollection
          ? EmptyPlaceholder.MESSAGE_NO_COLLECTION_RESULTS
          : EmptyPlaceholder.MESSAGE_NO_SEARCH_RESULTS}
      </h2>
      <div>${nullResultIcon}</div>
    `;
  }

  private get serviceErrorTemplate(): TemplateResult {
    return html`
      <h2 class="title" data-testid="error-service-text-msg">
        ${EmptyPlaceholder.MESSAGE_SERVICE_ERROR}
      </h2>
      <div>${nullResultIcon}</div>
      <p class="error-details">
        ${EmptyPlaceholder.MESSAGE_SERVICE_ERROR_DETAIL}
      </p>
      ${this.retryButtonTemplate}
    `;
  }

  private get retryButtonTemplate(): TemplateResult {
    return html`
      <button
        type="button"
        class="retry-button"
        data-testid="error-retry-button"
        @click=${this.retryClicked}
      >
        ${EmptyPlaceholder.LABEL_RETRY}
      </button>
    `;
  }

  private retryClicked(): void {
    this.dispatchEvent(new CustomEvent('retryRequested'));
  }

  private get queryErrorTemplate(): TemplateResult {
    if (this.serviceFailure) return this.serviceErrorTemplate;

    // Added data-testid for Playwright testing
    return html`
      <h2 class="title" data-testid="error-query-text-msg">
        ${EmptyPlaceholder.MESSAGE_QUERY_ERROR}
      </h2>
      <div>${nullResultIcon}</div>
      <p class="error-details">
        ${EmptyPlaceholder.QUERY_ERROR_DETAILS_MESSAGE} ${this.detailMessage}
      </p>
      ${this.retryButtonTemplate}
    `;
  }

  private get collectionErrorTemplate(): TemplateResult {
    if (this.serviceFailure) return this.serviceErrorTemplate;

    // Added data-testid for Playwright testing
    return html`
      <h2 class="title" data-testid="error-collection-text-msg">
        ${EmptyPlaceholder.MESSAGE_COLLECTION_ERROR}
      </h2>
      <div>${nullResultIcon}</div>
      <p class="error-details">
        ${EmptyPlaceholder.QUERY_ERROR_DETAILS_MESSAGE} ${this.detailMessage}
      </p>
      ${this.retryButtonTemplate}
    `;
  }

  static get styles(): CSSResultGroup {
    return css`
      :host {
        text-align: center;
        width: 100%;
      }

      a {
        text-decoration: none;
      }
      a:link {
        color: var(--ia-theme-link-color, #4b64ff);
      }
      a:hover {
        text-decoration: underline;
      }

      .placeholder {
        display: block;
      }

      .desktop svg {
        max-height: 40rem;
      }
      .desktop .title,
      .desktop .error-details {
        margin: 4rem 0;
      }

      .mobile svg {
        max-height: 20rem;
      }
      .mobile .title,
      .mobile .error-details {
        margin: 2rem 0.5;
      }

      .error-details {
        font-size: 1.2rem;
        word-break: break-word;
      }

      .retry-button {
        font: inherit;
        font-size: 1.4rem;
        padding: 0.8rem 2rem;
        border: 1px solid var(--ia-theme-link-color, #4b64ff);
        border-radius: 4px;
        background: transparent;
        color: var(--ia-theme-link-color, #4b64ff);
        cursor: pointer;
      }
      .retry-button:hover,
      .retry-button:focus-visible {
        background: var(--ia-theme-link-color, #4b64ff);
        color: #fff;
      }
    `;
  }
}
