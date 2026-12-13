import {
  getDisplayPriceForSubscriptionProduct,
  getPremiumBillingPeriodTranslationKey,
  getPlanForProductId,
  getProductIdForPlan,
  getProductPriority,
  inferPurchaseType,
  isKnownPremiumProductId,
  isMonthlyTrialOffer,
  MONTHLY_TRIAL_OFFER_ID,
  resolvePremiumPlanBillingDetails,
  resolvePremiumSavingsPercent,
  resolveStoreSubscriptionLabelKey,
  resolveMonthlyStandardOffer,
  resolveMonthlyTrialOffer,
  shouldTreatRestoreAsSuccess,
  sortPurchasesByPremiumPriority,
  SUBSCRIPTION_PRODUCT_IDS,
} from '@/src/context/premiumBilling';

describe('premiumBilling helpers', () => {
  it('maps plans to expected product IDs', () => {
    expect(getProductIdForPlan('monthly')).toBe(SUBSCRIPTION_PRODUCT_IDS.monthly);
    expect(getProductIdForPlan('yearly')).toBe(SUBSCRIPTION_PRODUCT_IDS.yearly);
  });

  it('maps known product IDs to plans', () => {
    expect(getPlanForProductId(SUBSCRIPTION_PRODUCT_IDS.monthly)).toBe('monthly');
    expect(getPlanForProductId(SUBSCRIPTION_PRODUCT_IDS.yearly)).toBe('yearly');
    expect(getPlanForProductId('unknown_product')).toBeNull();
  });

  it('infers purchase type as subscription', () => {
    expect(inferPurchaseType()).toBe('subs');
    expect(inferPurchaseType(SUBSCRIPTION_PRODUCT_IDS.monthly)).toBe('subs');
    expect(inferPurchaseType(SUBSCRIPTION_PRODUCT_IDS.yearly)).toBe('subs');
  });

  it('recognizes known subscription premium products', () => {
    expect(isKnownPremiumProductId(SUBSCRIPTION_PRODUCT_IDS.monthly)).toBe(true);
    expect(isKnownPremiumProductId(SUBSCRIPTION_PRODUCT_IDS.yearly)).toBe(true);
    expect(isKnownPremiumProductId('anything_else')).toBe(false);
  });

  it('prioritizes yearly before monthly before unknown', () => {
    const yearlyPriority = getProductPriority(SUBSCRIPTION_PRODUCT_IDS.yearly);
    const monthlyPriority = getProductPriority(SUBSCRIPTION_PRODUCT_IDS.monthly);
    const unknownPriority = getProductPriority('unknown');

    expect(yearlyPriority).toBeLessThan(monthlyPriority);
    expect(monthlyPriority).toBeLessThan(unknownPriority);
  });

  it('resolves monthly trial offers by offerId', () => {
    const trialOffer = {
      basePlanId: 'monthly',
      offerId: MONTHLY_TRIAL_OFFER_ID,
      offerTags: [],
      offerToken: 'trial-token-by-id',
      pricingPhases: { pricingPhaseList: [] },
    } as any;

    expect(isMonthlyTrialOffer(trialOffer)).toBe(true);
    expect(resolveMonthlyTrialOffer([trialOffer])).toEqual({
      isEligible: true,
      offerToken: 'trial-token-by-id',
    });
  });

  it('resolves monthly trial offers by offerTags fallback', () => {
    const trialOffer = {
      basePlanId: 'monthly',
      offerId: null,
      offerTags: ['starter', MONTHLY_TRIAL_OFFER_ID],
      offerToken: 'trial-token-by-tag',
      pricingPhases: { pricingPhaseList: [] },
    } as any;

    expect(isMonthlyTrialOffer(trialOffer)).toBe(true);
    expect(resolveMonthlyTrialOffer([trialOffer])).toEqual({
      isEligible: true,
      offerToken: 'trial-token-by-tag',
    });
  });

  it('marks trial as unavailable when no matching offer is found', () => {
    const nonTrialOffer = {
      basePlanId: 'monthly',
      offerId: 'standard-offer',
      offerTags: ['regular'],
      offerToken: 'regular-token',
      pricingPhases: { pricingPhaseList: [] },
    } as any;

    expect(resolveMonthlyTrialOffer([nonTrialOffer])).toEqual({
      isEligible: false,
      offerToken: null,
    });
  });

  it('resolves monthly trial offers by pricing phase fallback', () => {
    const trialOfferWithoutIdOrTag = {
      basePlanId: 'monthly',
      offerId: null,
      offerTags: [],
      offerToken: 'trial-token-by-phase',
      pricingPhases: {
        pricingPhaseList: [
          {
            billingCycleCount: 1,
            billingPeriod: 'P7D',
            formattedPrice: 'Free',
            priceAmountMicros: '0',
            priceCurrencyCode: 'USD',
            recurrenceMode: 2,
          },
          {
            billingCycleCount: 0,
            billingPeriod: 'P1M',
            formattedPrice: '$3.00',
            priceAmountMicros: '3000000',
            priceCurrencyCode: 'USD',
            recurrenceMode: 1,
          },
        ],
      },
    } as any;

    expect(isMonthlyTrialOffer(trialOfferWithoutIdOrTag)).toBe(true);
    expect(resolveMonthlyTrialOffer([trialOfferWithoutIdOrTag])).toEqual({
      isEligible: true,
      offerToken: 'trial-token-by-phase',
    });
  });

  it('does not mark non-monthly free-intro offers as trial fallback matches', () => {
    const nonMonthlyIntroOffer = {
      basePlanId: 'monthly',
      offerId: null,
      offerTags: [],
      offerToken: 'non-trial-token',
      pricingPhases: {
        pricingPhaseList: [
          {
            billingCycleCount: 1,
            billingPeriod: 'P7D',
            formattedPrice: 'Free',
            priceAmountMicros: '0',
            priceCurrencyCode: 'USD',
            recurrenceMode: 2,
          },
          {
            billingCycleCount: 0,
            billingPeriod: 'P1Y',
            formattedPrice: '$30.00',
            priceAmountMicros: '30000000',
            priceCurrencyCode: 'USD',
            recurrenceMode: 1,
          },
        ],
      },
    } as any;

    expect(isMonthlyTrialOffer(nonMonthlyIntroOffer)).toBe(false);
    expect(resolveMonthlyTrialOffer([nonMonthlyIntroOffer])).toEqual({
      isEligible: false,
      offerToken: null,
    });
  });

  it('resolves standard monthly offer token when trial and non-trial offers are present', () => {
    const trialOffer = {
      basePlanId: 'monthly',
      offerId: MONTHLY_TRIAL_OFFER_ID,
      offerTags: [MONTHLY_TRIAL_OFFER_ID],
      offerToken: 'trial-token',
      pricingPhases: {
        pricingPhaseList: [
          {
            billingCycleCount: 1,
            billingPeriod: 'P7D',
            formattedPrice: 'Free',
            priceAmountMicros: '0',
            priceCurrencyCode: 'USD',
            recurrenceMode: 2,
          },
          {
            billingCycleCount: 0,
            billingPeriod: 'P1M',
            formattedPrice: '$3.00',
            priceAmountMicros: '3000000',
            priceCurrencyCode: 'USD',
            recurrenceMode: 1,
          },
        ],
      },
    } as any;

    const standardOffer = {
      basePlanId: 'monthly',
      offerId: 'standard-monthly',
      offerTags: ['standard'],
      offerToken: 'standard-token',
      pricingPhases: {
        pricingPhaseList: [
          {
            billingCycleCount: 0,
            billingPeriod: 'P1M',
            formattedPrice: '$3.00',
            priceAmountMicros: '3000000',
            priceCurrencyCode: 'USD',
            recurrenceMode: 1,
          },
        ],
      },
    } as any;

    expect(resolveMonthlyStandardOffer([trialOffer, standardOffer])).toEqual({
      offerToken: 'standard-token',
    });
  });

  it('returns null standard token when only trial offer exists', () => {
    const trialOffer = {
      basePlanId: 'monthly',
      offerId: MONTHLY_TRIAL_OFFER_ID,
      offerTags: [MONTHLY_TRIAL_OFFER_ID],
      offerToken: 'trial-token',
      pricingPhases: { pricingPhaseList: [] },
    } as any;

    expect(resolveMonthlyStandardOffer([trialOffer])).toEqual({
      offerToken: null,
    });
  });

  it('does not classify trial-pattern monthly offers as standard monthly offers', () => {
    const trialPatternOffer = {
      basePlanId: 'monthly',
      offerId: null,
      offerTags: [],
      offerToken: 'trial-pattern-token',
      pricingPhases: {
        pricingPhaseList: [
          {
            billingCycleCount: 1,
            billingPeriod: 'P7D',
            formattedPrice: 'Free',
            priceAmountMicros: '0',
            priceCurrencyCode: 'USD',
            recurrenceMode: 2,
          },
          {
            billingCycleCount: 0,
            billingPeriod: 'P1M',
            formattedPrice: '$3.00',
            priceAmountMicros: '3000000',
            priceCurrencyCode: 'USD',
            recurrenceMode: 1,
          },
        ],
      },
    } as any;

    expect(resolveMonthlyStandardOffer([trialPatternOffer])).toEqual({
      offerToken: null,
    });
  });

  it('selects a paid recurring price even when first phase is free trial', () => {
    const monthlyProduct = {
      displayPrice: '$3.00',
      id: SUBSCRIPTION_PRODUCT_IDS.monthly,
      platform: 'android',
      subscriptionOfferDetailsAndroid: [
        {
          basePlanId: 'monthly',
          offerId: MONTHLY_TRIAL_OFFER_ID,
          offerTags: [MONTHLY_TRIAL_OFFER_ID],
          offerToken: 'trial-token',
          pricingPhases: {
            pricingPhaseList: [
              {
                billingCycleCount: 1,
                billingPeriod: 'P7D',
                formattedPrice: 'Free',
                priceAmountMicros: '0',
                priceCurrencyCode: 'USD',
                recurrenceMode: 2,
              },
              {
                billingCycleCount: 0,
                billingPeriod: 'P1M',
                formattedPrice: '$3.00',
                priceAmountMicros: '3000000',
                priceCurrencyCode: 'USD',
                recurrenceMode: 1,
              },
            ],
          },
        },
      ],
      type: 'subs',
    } as any;

    expect(getDisplayPriceForSubscriptionProduct(monthlyProduct)).toBe('$3.00');
  });

  it('derives trial duration from the default subscription option free phase', () => {
    const billingDetails = resolvePremiumPlanBillingDetails({
      plan: 'monthly',
      platform: 'android',
      product: {
        defaultOption: {
          billingPeriod: {
            iso8601: 'P1M',
            unit: 'MONTH',
            value: 1,
          },
          freePhase: {
            billingPeriod: {
              iso8601: 'P7D',
              unit: 'DAY',
              value: 7,
            },
          },
          fullPricePhase: {
            price: {
              formatted: '$3.00',
            },
          },
        },
        priceString: '$3.00',
      } as any,
    });

    expect(billingDetails).toEqual({
      hasTrialAvailable: true,
      priceAmount: null,
      pricePerMonthDisplay: null,
      recurringPeriod: {
        iso8601: 'P1M',
        unit: 'month',
        value: 1,
      },
      recurringPrice: '$3.00',
      storeLabelKey: 'premium.storeNameGooglePlay',
      trialPeriod: {
        iso8601: 'P7D',
        unit: 'day',
        value: 7,
      },
    });
  });

  it('falls back to intro price details when the default option omits a free phase', () => {
    const billingDetails = resolvePremiumPlanBillingDetails({
      plan: 'monthly',
      platform: 'ios',
      product: {
        introPrice: {
          period: 'P1W',
          periodNumberOfUnits: 1,
          periodUnit: 'WEEK',
        },
        priceString: '$3.00',
        subscriptionPeriod: 'P1M',
      } as any,
    });

    expect(billingDetails.trialPeriod).toEqual({
      iso8601: 'P1W',
      unit: 'week',
      value: 1,
    });
    expect(billingDetails.storeLabelKey).toBe('premium.storeNameAppStore');
  });

  it('derives recurring cadence from store billing periods and falls back to known plan cadence', () => {
    expect(
      resolvePremiumPlanBillingDetails({
        plan: 'yearly',
        platform: 'android',
        product: {
          priceString: '$30.00',
          subscriptionPeriod: 'P1Y',
        } as any,
      }).recurringPeriod
    ).toEqual({
      iso8601: 'P1Y',
      unit: 'year',
      value: 1,
    });

    expect(
      resolvePremiumPlanBillingDetails({
        plan: 'monthly',
        platform: 'android',
        product: {
          priceString: '$3.00',
        } as any,
      }).recurringPeriod
    ).toEqual({
      iso8601: 'P1M',
      unit: 'month',
      value: 1,
    });
  });

  it('resolves the expected store label and period translation keys', () => {
    expect(resolveStoreSubscriptionLabelKey('android')).toBe('premium.storeNameGooglePlay');
    expect(resolveStoreSubscriptionLabelKey('ios')).toBe('premium.storeNameAppStore');
    expect(resolveStoreSubscriptionLabelKey('web')).toBe('premium.storeNameGeneric');
    expect(getPremiumBillingPeriodTranslationKey('day')).toBe('premium.periodDay');
    expect(getPremiumBillingPeriodTranslationKey('year')).toBe('premium.periodYear');
  });

  it('computes yearly savings versus paying monthly for 12 months', () => {
    expect(
      resolvePremiumSavingsPercent({ monthlyPriceAmount: 15.99, yearlyPriceAmount: 99.99 })
    ).toBe(48);
    expect(resolvePremiumSavingsPercent({ monthlyPriceAmount: 3, yearlyPriceAmount: 12 })).toBe(67);
  });

  it('returns null savings when prices are missing or yearly is not cheaper', () => {
    expect(
      resolvePremiumSavingsPercent({ monthlyPriceAmount: null, yearlyPriceAmount: 12 })
    ).toBeNull();
    expect(
      resolvePremiumSavingsPercent({ monthlyPriceAmount: 3, yearlyPriceAmount: null })
    ).toBeNull();
    expect(
      resolvePremiumSavingsPercent({ monthlyPriceAmount: 3, yearlyPriceAmount: 36 })
    ).toBeNull();
    expect(resolvePremiumSavingsPercent({ monthlyPriceAmount: 0, yearlyPriceAmount: 12 })).toBeNull();
  });

  it('exposes the numeric price and formatted monthly-equivalent from the store product', () => {
    const details = resolvePremiumPlanBillingDetails({
      plan: 'yearly',
      platform: 'android',
      product: {
        price: 99.99,
        pricePerMonthString: '$8.33',
        priceString: '$99.99',
        subscriptionPeriod: 'P1Y',
      } as any,
    });

    expect(details.priceAmount).toBe(99.99);
    expect(details.pricePerMonthDisplay).toBe('$8.33');
  });

  it('leaves monthly-equivalent price null when the store omits it', () => {
    const details = resolvePremiumPlanBillingDetails({
      plan: 'yearly',
      platform: 'android',
      product: { price: 12, priceString: '$12.00', subscriptionPeriod: 'P1Y' } as any,
    });

    expect(details.pricePerMonthDisplay).toBeNull();
  });

  it('keeps restore scan running for non-entitled validation results', () => {
    expect(
      shouldTreatRestoreAsSuccess({
        validationSucceeded: true,
        isPremium: false,
      })
    ).toBe(false);

    expect(
      shouldTreatRestoreAsSuccess({
        validationSucceeded: true,
        isPremium: true,
      })
    ).toBe(true);
  });

  it('sorts purchases deterministically by existing premium priority', () => {
    const sorted = sortPurchasesByPremiumPriority([
      { productId: SUBSCRIPTION_PRODUCT_IDS.monthly },
      { productId: SUBSCRIPTION_PRODUCT_IDS.yearly },
    ]);

    expect(sorted.map((purchase) => purchase.productId)).toEqual([
      SUBSCRIPTION_PRODUCT_IDS.yearly,
      SUBSCRIPTION_PRODUCT_IDS.monthly,
    ]);
  });
});

describe('resolveNoTrialSubscriptionOption', () => {
  const { resolveNoTrialSubscriptionOption } = require('@/src/context/premiumBilling');
  const trialOption = { id: 'monthly:one-week-trial', isBasePlan: false, freePhase: { p: 1 }, introPhase: null };
  const basePlan = { id: 'monthly', isBasePlan: true, freePhase: null, introPhase: null };
  const introOnly = { id: 'monthly:intro', isBasePlan: false, freePhase: null, introPhase: { p: 1 } };

  it('picks the base plan when the default option is a free trial', () => {
    expect(
      resolveNoTrialSubscriptionOption({
        defaultOption: trialOption,
        subscriptionOptions: [trialOption, introOnly, basePlan],
      })
    ).toBe(basePlan);
  });

  it('falls back to any option without a free or intro phase', () => {
    const plain = { id: 'monthly:plain', isBasePlan: false, freePhase: null, introPhase: null };
    expect(
      resolveNoTrialSubscriptionOption({
        defaultOption: trialOption,
        subscriptionOptions: [trialOption, introOnly, plain],
      })
    ).toBe(plain);
  });

  it('gives nothing when there is no store trial to avoid', () => {
    expect(
      resolveNoTrialSubscriptionOption({ defaultOption: basePlan, subscriptionOptions: [basePlan] })
    ).toBeNull();
    expect(resolveNoTrialSubscriptionOption(null)).toBeNull();
  });

  it('gives nothing when every option has a trial', () => {
    expect(
      resolveNoTrialSubscriptionOption({ defaultOption: trialOption, subscriptionOptions: [trialOption] })
    ).toBeNull();
  });
});
