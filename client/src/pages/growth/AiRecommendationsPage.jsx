import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Plug, Sparkles } from 'lucide-react';
import {
  fetchGrowthIntegrations,
  fetchGrowthRecommendations,
} from '@/services/growthService';
import { getApiErrorMessage } from '@/services/api';
import { formatDateTime } from '@/utils/formatters';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge } from '@/components/common/Badge';
import { Alert } from '@/components/common/Alert';
import { LoadingState } from '@/components/common/LoadingState';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/common/Card';

export default function AiRecommendationsPage() {
  const {
    data: recData,
    isLoading: recLoading,
    isError: recError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['growth-recommendations'],
    queryFn: fetchGrowthRecommendations,
  });

  const { data: intData, isLoading: intLoading } = useQuery({
    queryKey: ['growth-integrations'],
    queryFn: fetchGrowthIntegrations,
  });

  const recommendations = recData?.recommendations || [];
  const connectors = intData?.connectors || [];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="AI Business Recommendations & Integrations"
        description="Actionable evidence-backed ERP recommendations plus external ad & analytics connector readiness"
      />

      {recError && (
        <ErrorState
          title="Unable to generate recommendations"
          message={getApiErrorMessage(error)}
          onRetry={refetch}
        />
      )}

      {recData?.dataScopeNote && (
        <Alert variant="info" title={`Generated ${formatDateTime(recData.generatedAt)}`}>
          {recData.dataScopeNote}
        </Alert>
      )}

      {recLoading ? (
        <LoadingState label="Analyzing company sales, stockouts, festivals, and campaigns..." rows={4} />
      ) : recommendations.length === 0 ? (
        <EmptyState
          title="No urgent recommendations right now"
          description="Your company sales, stock levels, and campaign metrics currently show no stockout risks, ROAS inefficiencies, or sharp declines."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {recommendations.map((rec) => (
            <Card key={rec.id}>
              <CardHeader>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <Badge
                    variant={
                      rec.severity === 'critical'
                        ? 'danger'
                        : rec.severity === 'warning'
                          ? 'warning'
                          : 'info'
                    }
                  >
                    {rec.category}
                  </Badge>
                  <span className="text-xs text-slate-500">{rec.relevantPeriod}</span>
                </div>
                <CardTitle className="flex items-start gap-2 text-base">
                  <Sparkles className="h-4 w-4 text-emerald-600 shrink-0 mt-1" />
                  <span>{rec.title}</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs text-slate-600">
                <p>
                  <strong className="text-slate-900">Evidence:</strong> {rec.evidence}
                </p>
                <p>
                  <strong className="text-slate-900">Reason:</strong> {rec.reason}
                </p>
                <p>
                  <strong className="text-slate-900">Confidence / Limitations:</strong>{' '}
                  {rec.confidenceOrLimitation}
                </p>
                <p>
                  <strong className="text-slate-900">Suggested Action:</strong>{' '}
                  {rec.suggestedAction}
                </p>
                {rec.actionRoute && (
                  <div className="pt-2">
                    <Link
                      to={rec.actionRoute}
                      className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                    >
                      Open module <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Plug className="h-4 w-4 text-slate-700" />
            External Analytics Integrations (Future-Ready Architecture)
          </CardTitle>
          <CardDescription>
            Manual data entry and UTM order attribution remain active until live platform API credentials are supplied
          </CardDescription>
        </CardHeader>
        <CardContent>
          {intLoading ? (
            <LoadingState label="Checking connector configuration..." rows={2} />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {connectors.map((conn) => (
                <div
                  key={conn.key}
                  className="rounded-lg border border-slate-200 p-4 space-y-2 bg-slate-50/50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{conn.name}</p>
                      <p className="text-xs text-slate-500">{conn.category}</p>
                    </div>
                    <Badge variant={conn.connected ? 'success' : 'default'}>
                      {conn.connected ? 'Connected' : 'Not Configured'}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600">{conn.description}</p>
                  <p className="text-[11px] text-slate-500">
                    Env Keys: <code>{conn.requiredEnvVars.join(', ')}</code>
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
