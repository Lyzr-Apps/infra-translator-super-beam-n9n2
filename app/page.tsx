'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import { callAIAgent, AIAgentResponse } from '@/lib/aiAgent'
import { uploadAndTrainDocument, getDocuments, deleteDocuments, crawlWebsite } from '@/lib/ragKnowledgeBase'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Progress } from '@/components/ui/progress'
import {
  Loader2, ChevronLeft, ChevronRight, Plus, Send, Copy, Check, Upload,
  Trash2, Globe, X, AlertTriangle, CheckCircle2, XCircle, Clock, Play,
  ArrowRight, ArrowLeft, FileText, RefreshCw, Terminal, Shield, BookOpen,
  Database, LayoutDashboard, Code2, Zap, Server, Box, ChevronDown,
  ChevronUp
} from 'lucide-react'

// ─── Constants ───────────────────────────────────────────────────────────────

const AGENT_IDS = {
  schemaAssistant: '699e0e51a79fe05f9bfd5056',
  validationPlanning: '699e0e51d90808c0813ce758',
  execution: '699e0e5151690e37c3337a40',
  infraCatalog: '699e0e51a79fe05f9bfd5058',
}

const RAG_ID = '699e0e1be9e49857cb7aaf1d'

const AGENTS_INFO = [
  { id: AGENT_IDS.schemaAssistant, name: 'Schema Assistant', purpose: 'Helps author and fix JSON schemas' },
  { id: AGENT_IDS.validationPlanning, name: 'Validation & Planning', purpose: 'Validates schemas and generates Terraform plans' },
  { id: AGENT_IDS.execution, name: 'Execution', purpose: 'Constructs Terraform apply commands' },
  { id: AGENT_IDS.infraCatalog, name: 'Infra Catalog', purpose: 'Answers questions about infrastructure catalog' },
]

// ─── Types ───────────────────────────────────────────────────────────────────

type RequestStatus = 'draft' | 'validated' | 'planned' | 'approved' | 'applied' | 'failed'
type Screen = 'dashboard' | 'schema' | 'validation' | 'execution' | 'catalog' | 'knowledge'

interface ProvisioningRequest {
  id: string
  name: string
  environment: string
  provider: string
  description: string
  schema: string
  status: RequestStatus
  createdAt: string
  validationResult: any | null
  planResult: any | null
  executionResult: any | null
}

interface SchemaAssistantResponse {
  schema_suggestion?: string
  explanation?: string
  validation_notes?: string
  recommended_resources?: string
  complete_schema?: string
}

interface ValidationResponse {
  validation_status?: string
  validation_errors?: string
  validation_warnings?: string
  terraform_plan?: string
  execution_order?: string
  module_paths?: string
  state_backend_config?: string
}

interface ExecutionResponse {
  execution_steps?: string
  init_commands?: string
  apply_commands?: string
  state_config?: string
  rollback_plan?: string
  prerequisites?: string
  estimated_duration?: string
}

interface CatalogResponse {
  answer?: string
  related_resources?: string
  examples?: string
  version_info?: string
  compatibility_notes?: string
}

interface CatalogConversation {
  id: string
  question: string
  response: CatalogResponse
}

// ─── Utility functions ───────────────────────────────────────────────────────

function safeParseJSON(str: string | undefined | null): any {
  if (!str) return str
  if (typeof str !== 'string') return str
  try {
    return JSON.parse(str)
  } catch {
    return str
  }
}

function generateId(): string {
  return Math.random().toString(36).substring(2, 11) + Date.now().toString(36)
}

function getStatusColor(status: RequestStatus): string {
  const colors: Record<RequestStatus, string> = {
    draft: 'bg-gray-600 text-gray-200',
    validated: 'bg-blue-600/80 text-blue-100',
    planned: 'bg-amber-600/80 text-amber-100',
    approved: 'bg-green-600/80 text-green-100',
    applied: 'bg-emerald-600/80 text-emerald-100',
    failed: 'bg-red-600/80 text-red-100',
  }
  return colors[status] || 'bg-gray-600 text-gray-200'
}

function formatDate(dateStr: string): string {
  try {
    const d = new Date(dateStr)
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  } catch {
    return dateStr
  }
}

// ─── Markdown Renderer ──────────────────────────────────────────────────────

function formatInline(text: string): React.ReactNode {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) {
    const codeParts = text.split(/`(.*?)`/g)
    if (codeParts.length === 1) return text
    return (
      <>
        {codeParts.map((part, i) =>
          i % 2 === 1 ? (
            <code key={i} className="bg-gray-800 text-indigo-300 px-1 py-0.5 rounded text-xs font-mono">{part}</code>
          ) : (
            <React.Fragment key={i}>{part}</React.Fragment>
          )
        )}
      </>
    )
  }
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <strong key={i} className="font-semibold text-gray-100">{part}</strong>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </>
  )
}

function renderMarkdown(text: string | undefined | null) {
  if (!text) return null
  const str = typeof text === 'string' ? text : String(text)
  return (
    <div className="space-y-1.5">
      {str.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return <h4 key={i} className="font-semibold text-sm mt-3 mb-1 text-gray-100">{line.slice(4)}</h4>
        if (line.startsWith('## '))
          return <h3 key={i} className="font-semibold text-base mt-3 mb-1 text-gray-100">{line.slice(3)}</h3>
        if (line.startsWith('# '))
          return <h2 key={i} className="font-bold text-lg mt-4 mb-2 text-gray-100">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* '))
          return <li key={i} className="ml-4 list-disc text-sm text-gray-300">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line))
          return <li key={i} className="ml-4 list-decimal text-sm text-gray-300">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm text-gray-300">{formatInline(line)}</p>
      })}
    </div>
  )
}

// ─── Code Block ──────────────────────────────────────────────────────────────

function CodeBlock({ content, title }: { content: string | undefined | null; title?: string }) {
  const [copied, setCopied] = useState(false)
  if (!content) return null

  const parsed = safeParseJSON(content)
  const text = typeof parsed === 'object' && parsed !== null ? JSON.stringify(parsed, null, 2) : String(content)

  const handleCopy = () => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  return (
    <div className="rounded-lg border border-gray-700 overflow-hidden">
      {title && (
        <div className="flex items-center justify-between px-3 py-2 bg-gray-800/80 border-b border-gray-700">
          <span className="text-xs font-medium text-gray-400">{title}</span>
          <button onClick={handleCopy} className="text-gray-400 hover:text-gray-200 transition-colors">
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        </div>
      )}
      {!title && (
        <div className="flex justify-end px-3 py-1.5 bg-gray-800/60">
          <button onClick={handleCopy} className="text-gray-400 hover:text-gray-200 transition-colors">
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        </div>
      )}
      <pre className="p-3 bg-gray-950 overflow-x-auto max-h-80">
        <code className="text-xs font-mono text-green-400 whitespace-pre-wrap break-words">{text}</code>
      </pre>
    </div>
  )
}

// ─── Sample Data ─────────────────────────────────────────────────────────────

const SAMPLE_REQUESTS: ProvisioningRequest[] = [
  {
    id: 'req-001',
    name: 'Production VPC Setup',
    environment: 'prod',
    provider: 'AWS',
    description: 'Multi-AZ VPC with public and private subnets',
    schema: JSON.stringify({ resource_type: 'aws_vpc', cidr_block: '10.0.0.0/16', enable_dns_support: true, subnets: [{ type: 'public', cidr: '10.0.1.0/24', az: 'us-east-1a' }, { type: 'private', cidr: '10.0.2.0/24', az: 'us-east-1b' }] }, null, 2),
    status: 'applied',
    createdAt: '2026-02-20T10:30:00Z',
    validationResult: null,
    planResult: null,
    executionResult: null,
  },
  {
    id: 'req-002',
    name: 'Staging K8s Cluster',
    environment: 'staging',
    provider: 'GCP',
    description: 'GKE cluster for staging workloads',
    schema: JSON.stringify({ resource_type: 'google_container_cluster', name: 'staging-cluster', location: 'us-central1', node_count: 3, machine_type: 'e2-medium' }, null, 2),
    status: 'validated',
    createdAt: '2026-02-22T14:15:00Z',
    validationResult: null,
    planResult: null,
    executionResult: null,
  },
  {
    id: 'req-003',
    name: 'Dev Database Instance',
    environment: 'dev',
    provider: 'AWS',
    description: 'PostgreSQL RDS instance for development',
    schema: JSON.stringify({ resource_type: 'aws_db_instance', engine: 'postgres', engine_version: '15.4', instance_class: 'db.t3.micro', allocated_storage: 20 }, null, 2),
    status: 'draft',
    createdAt: '2026-02-24T09:00:00Z',
    validationResult: null,
    planResult: null,
    executionResult: null,
  },
  {
    id: 'req-004',
    name: 'Azure Storage Account',
    environment: 'prod',
    provider: 'Azure',
    description: 'Blob storage for production assets',
    schema: JSON.stringify({ resource_type: 'azurerm_storage_account', account_tier: 'Standard', account_replication_type: 'GRS', access_tier: 'Hot' }, null, 2),
    status: 'planned',
    createdAt: '2026-02-23T16:45:00Z',
    validationResult: null,
    planResult: null,
    executionResult: null,
  },
  {
    id: 'req-005',
    name: 'Load Balancer Config',
    environment: 'prod',
    provider: 'AWS',
    description: 'Application Load Balancer for web services',
    schema: JSON.stringify({ resource_type: 'aws_lb', load_balancer_type: 'application', internal: false, subnets: ['subnet-abc', 'subnet-def'] }, null, 2),
    status: 'failed',
    createdAt: '2026-02-21T11:20:00Z',
    validationResult: null,
    planResult: null,
    executionResult: null,
  },
]

// ─── ErrorBoundary ───────────────────────────────────────────────────────────

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-gray-950 text-gray-100">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-gray-400 mb-4 text-sm">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 bg-indigo-600 text-white rounded-md text-sm hover:bg-indigo-500 transition-colors"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ─── Sidebar ─────────────────────────────────────────────────────────────────

function SidebarNav({ currentScreen, onNavigate, collapsed, onToggle }: {
  currentScreen: Screen
  onNavigate: (screen: Screen) => void
  collapsed: boolean
  onToggle: () => void
}) {
  const navItems: { screen: Screen; icon: React.ReactNode; label: string }[] = [
    { screen: 'dashboard', icon: <LayoutDashboard className="h-5 w-5" />, label: 'Dashboard' },
    { screen: 'schema', icon: <Code2 className="h-5 w-5" />, label: 'Schema Builder' },
    { screen: 'validation', icon: <Shield className="h-5 w-5" />, label: 'Validation' },
    { screen: 'execution', icon: <Terminal className="h-5 w-5" />, label: 'Execution' },
    { screen: 'catalog', icon: <BookOpen className="h-5 w-5" />, label: 'Infra Catalog' },
    { screen: 'knowledge', icon: <Database className="h-5 w-5" />, label: 'Knowledge Base' },
  ]

  return (
    <div className={cn("flex flex-col h-full bg-gray-900/80 border-r border-gray-800 transition-all duration-300 flex-shrink-0", collapsed ? "w-16" : "w-56")}>
      <div className="flex items-center gap-2 px-3 py-4 border-b border-gray-800 min-h-[56px]">
        <div className="flex items-center justify-center w-8 h-8 bg-indigo-600 rounded-lg flex-shrink-0">
          <Zap className="h-4 w-4 text-white" />
        </div>
        {!collapsed && <span className="text-sm font-bold text-white tracking-wide">InfraForge</span>}
      </div>
      <nav className="flex-1 py-3 space-y-0.5 px-2 overflow-y-auto">
        {navItems.map((item) => (
          <button
            key={item.screen}
            onClick={() => onNavigate(item.screen)}
            title={collapsed ? item.label : undefined}
            className={cn(
              "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200",
              currentScreen === item.screen
                ? "bg-indigo-600/20 text-indigo-400 border border-indigo-500/30"
                : "text-gray-400 hover:text-gray-200 hover:bg-gray-800/60 border border-transparent"
            )}
          >
            <span className="flex-shrink-0">{item.icon}</span>
            {!collapsed && <span>{item.label}</span>}
          </button>
        ))}
      </nav>
      <div className="px-2 pb-3 flex-shrink-0">
        <button
          onClick={onToggle}
          className="w-full flex items-center justify-center p-2 rounded-lg text-gray-500 hover:text-gray-300 hover:bg-gray-800/60 transition-colors"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>
    </div>
  )
}

// ─── Dashboard Screen ────────────────────────────────────────────────────────

function DashboardScreen({ requests, onNewRequest, onSelectRequest, showSample }: {
  requests: ProvisioningRequest[]
  onNewRequest: () => void
  onSelectRequest: (req: ProvisioningRequest) => void
  showSample: boolean
}) {
  const displayRequests = showSample ? SAMPLE_REQUESTS : requests

  const stats = {
    total: displayRequests.length,
    active: displayRequests.filter(r => ['validated', 'planned', 'approved'].includes(r.status)).length,
    pending: displayRequests.filter(r => r.status === 'planned').length,
    failed: displayRequests.filter(r => r.status === 'failed').length,
  }

  const statCards = [
    { label: 'Total Requests', value: stats.total, icon: <Server className="h-5 w-5" />, color: 'text-indigo-400' },
    { label: 'Active', value: stats.active, icon: <Play className="h-5 w-5" />, color: 'text-blue-400' },
    { label: 'Pending Approval', value: stats.pending, icon: <Clock className="h-5 w-5" />, color: 'text-amber-400' },
    { label: 'Failed', value: stats.failed, icon: <XCircle className="h-5 w-5" />, color: 'text-red-400' },
  ]

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Dashboard</h1>
          <p className="text-sm text-gray-400 mt-1">Self-Service Infrastructure Provisioning</p>
        </div>
        <Button onClick={onNewRequest} className="bg-indigo-600 hover:bg-indigo-500 text-white">
          <Plus className="h-4 w-4 mr-2" /> New Request
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((stat) => (
          <Card key={stat.label} className="bg-gray-900/50 border-gray-800 backdrop-blur">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-gray-400 mb-1">{stat.label}</p>
                  <p className="text-2xl font-bold text-white">{stat.value}</p>
                </div>
                <div className={cn("p-2 rounded-lg bg-gray-800/60", stat.color)}>
                  {stat.icon}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="bg-gray-900/50 border-gray-800 backdrop-blur">
        <CardHeader className="pb-3">
          <CardTitle className="text-base text-white">Provisioning Requests</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {displayRequests.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-gray-500">
              <Box className="h-10 w-10 mb-3 text-gray-600" />
              <p className="text-sm font-medium">No provisioning requests yet</p>
              <p className="text-xs text-gray-600 mt-1">Create your first infrastructure request to get started</p>
              <Button onClick={onNewRequest} variant="outline" className="mt-4 border-gray-700 text-gray-300 hover:bg-gray-800">
                <Plus className="h-4 w-4 mr-2" /> New Request
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-gray-800">
                    <th className="text-left text-xs font-medium text-gray-400 px-4 py-3">Name</th>
                    <th className="text-left text-xs font-medium text-gray-400 px-4 py-3">Environment</th>
                    <th className="text-left text-xs font-medium text-gray-400 px-4 py-3">Provider</th>
                    <th className="text-left text-xs font-medium text-gray-400 px-4 py-3">Status</th>
                    <th className="text-left text-xs font-medium text-gray-400 px-4 py-3">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {displayRequests.map((req) => (
                    <tr
                      key={req.id}
                      onClick={() => onSelectRequest(req)}
                      className="border-b border-gray-800/50 hover:bg-gray-800/30 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-3">
                        <span className="text-sm font-medium text-gray-200">{req.name}</span>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline" className="border-gray-700 text-gray-300 text-xs capitalize">{req.environment}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-sm text-gray-400">{req.provider}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={cn("px-2 py-0.5 rounded-full text-xs font-medium capitalize", getStatusColor(req.status))}>{req.status}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-xs text-gray-500">{formatDate(req.createdAt)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

// ─── Schema Builder Screen ───────────────────────────────────────────────────

function SchemaBuilderScreen({
  requests,
  setRequests,
  onNavigate,
  activeRequest,
  setActiveRequest,
  setActiveAgentId,
}: {
  requests: ProvisioningRequest[]
  setRequests: React.Dispatch<React.SetStateAction<ProvisioningRequest[]>>
  onNavigate: (screen: Screen) => void
  activeRequest: ProvisioningRequest | null
  setActiveRequest: React.Dispatch<React.SetStateAction<ProvisioningRequest | null>>
  setActiveAgentId: React.Dispatch<React.SetStateAction<string | null>>
}) {
  const [projectName, setProjectName] = useState(activeRequest?.name || '')
  const [environment, setEnvironment] = useState(activeRequest?.environment || '')
  const [provider, setProvider] = useState(activeRequest?.provider || '')
  const [description, setDescription] = useState(activeRequest?.description || '')
  const [schemaContent, setSchemaContent] = useState(activeRequest?.schema || '')
  const [assistQuery, setAssistQuery] = useState('')
  const [assistResult, setAssistResult] = useState<SchemaAssistantResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (activeRequest) {
      setProjectName(activeRequest.name)
      setEnvironment(activeRequest.environment)
      setProvider(activeRequest.provider)
      setDescription(activeRequest.description)
      setSchemaContent(activeRequest.schema)
    }
  }, [activeRequest])

  const handleAssist = async () => {
    if (!assistQuery.trim()) return
    setLoading(true)
    setError(null)
    setActiveAgentId(AGENT_IDS.schemaAssistant)
    try {
      const message = `${assistQuery}\n\nContext:\nProject: ${projectName || 'Not specified'}\nEnvironment: ${environment || 'Not specified'}\nProvider: ${provider || 'Not specified'}\nDescription: ${description || 'Not specified'}\n\nCurrent Schema:\n${schemaContent || 'Empty'}`
      const result: AIAgentResponse = await callAIAgent(message, AGENT_IDS.schemaAssistant)
      if (result.success) {
        const data = result?.response?.result
        setAssistResult({
          schema_suggestion: data?.schema_suggestion ?? '',
          explanation: data?.explanation ?? '',
          validation_notes: data?.validation_notes ?? '',
          recommended_resources: data?.recommended_resources ?? '',
          complete_schema: data?.complete_schema ?? '',
        })
      } else {
        setError(result?.error || 'Failed to get schema assistance')
      }
    } catch (e: any) {
      setError(e?.message || 'An error occurred')
    } finally {
      setLoading(false)
      setActiveAgentId(null)
    }
  }

  const handleApplySchema = () => {
    if (assistResult?.complete_schema) {
      const parsed = safeParseJSON(assistResult.complete_schema)
      if (typeof parsed === 'object' && parsed !== null) {
        setSchemaContent(JSON.stringify(parsed, null, 2))
      } else {
        setSchemaContent(assistResult.complete_schema)
      }
    }
  }

  const buildRequest = (): ProvisioningRequest => {
    const now = new Date().toISOString()
    if (activeRequest) {
      return {
        ...activeRequest,
        name: projectName || 'Untitled Request',
        environment,
        provider,
        description,
        schema: schemaContent,
      }
    }
    return {
      id: generateId(),
      name: projectName || 'Untitled Request',
      environment,
      provider,
      description,
      schema: schemaContent,
      status: 'draft',
      createdAt: now,
      validationResult: null,
      planResult: null,
      executionResult: null,
    }
  }

  const handleSaveDraft = () => {
    const req = buildRequest()
    if (activeRequest) {
      setRequests(prev => prev.map(r => r.id === activeRequest.id ? req : r))
    } else {
      setRequests(prev => [...prev, req])
    }
    setActiveRequest(req)
  }

  const handleValidate = () => {
    handleSaveDraft()
    onNavigate('validation')
  }

  return (
    <div className="space-y-4 flex flex-col h-full">
      <div className="flex items-center justify-between flex-shrink-0">
        <div>
          <h1 className="text-2xl font-bold text-white">Schema Builder</h1>
          <p className="text-sm text-gray-400 mt-1">Author and refine your infrastructure schema</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={handleSaveDraft} className="border-gray-700 text-gray-300 hover:bg-gray-800">
            Save Draft
          </Button>
          <Button onClick={handleValidate} className="bg-indigo-600 hover:bg-indigo-500 text-white" disabled={!schemaContent.trim()}>
            Validate & Plan <ArrowRight className="h-4 w-4 ml-2" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 flex-shrink-0">
        <div className="space-y-1">
          <Label className="text-xs text-gray-400">Project Name</Label>
          <Input value={projectName} onChange={(e) => setProjectName(e.target.value)} placeholder="e.g. my-vpc-setup" className="bg-gray-900 border-gray-700 text-gray-200 text-sm" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-gray-400">Environment</Label>
          <Select value={environment} onValueChange={setEnvironment}>
            <SelectTrigger className="bg-gray-900 border-gray-700 text-gray-200 text-sm">
              <SelectValue placeholder="Select env" />
            </SelectTrigger>
            <SelectContent className="bg-gray-900 border-gray-700">
              <SelectItem value="dev">Development</SelectItem>
              <SelectItem value="staging">Staging</SelectItem>
              <SelectItem value="prod">Production</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-gray-400">Provider</Label>
          <Select value={provider} onValueChange={setProvider}>
            <SelectTrigger className="bg-gray-900 border-gray-700 text-gray-200 text-sm">
              <SelectValue placeholder="Select provider" />
            </SelectTrigger>
            <SelectContent className="bg-gray-900 border-gray-700">
              <SelectItem value="AWS">AWS</SelectItem>
              <SelectItem value="Azure">Azure</SelectItem>
              <SelectItem value="GCP">GCP</SelectItem>
              <SelectItem value="On-prem">On-prem</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-gray-400">Description</Label>
          <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Brief description..." className="bg-gray-900 border-gray-700 text-gray-200 text-sm" />
        </div>
      </div>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-4 min-h-0">
        <div className="flex flex-col min-h-0">
          <div className="flex items-center gap-2 mb-2 flex-shrink-0">
            <Code2 className="h-4 w-4 text-indigo-400" />
            <span className="text-sm font-medium text-gray-300">Schema Editor</span>
          </div>
          <div className="flex-1 rounded-xl border border-gray-700 overflow-hidden bg-gray-950 min-h-[350px]">
            <Textarea
              value={schemaContent}
              onChange={(e) => setSchemaContent(e.target.value)}
              placeholder={'{\n  "resource_type": "aws_vpc",\n  "cidr_block": "10.0.0.0/16",\n  ...\n}'}
              className="w-full h-full min-h-[350px] bg-transparent border-0 text-green-400 font-mono text-sm p-4 resize-none focus-visible:ring-0 focus-visible:ring-offset-0"
              spellCheck={false}
            />
          </div>
        </div>

        <div className="flex flex-col min-h-0">
          <div className="flex items-center gap-2 mb-2 flex-shrink-0">
            <Zap className="h-4 w-4 text-indigo-400" />
            <span className="text-sm font-medium text-gray-300">AI Schema Assistant</span>
          </div>
          <Card className="flex-1 bg-gray-900/50 border-gray-800 flex flex-col overflow-hidden min-h-[350px]">
            <div className="p-3 border-b border-gray-800 flex-shrink-0">
              <div className="flex gap-2">
                <Input
                  value={assistQuery}
                  onChange={(e) => setAssistQuery(e.target.value)}
                  placeholder="Describe the infrastructure you need..."
                  className="bg-gray-800 border-gray-700 text-gray-200 text-sm flex-1"
                  onKeyDown={(e) => e.key === 'Enter' && !loading && handleAssist()}
                  disabled={loading}
                />
                <Button onClick={handleAssist} disabled={loading || !assistQuery.trim()} className="bg-indigo-600 hover:bg-indigo-500 text-white" size="sm">
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </Button>
              </div>
            </div>
            <ScrollArea className="flex-1">
              <div className="p-3">
                {error && (
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-red-950/30 border border-red-800/50 mb-3">
                    <XCircle className="h-4 w-4 text-red-400 flex-shrink-0 mt-0.5" />
                    <p className="text-sm text-red-300">{error}</p>
                  </div>
                )}
                {loading && (
                  <div className="flex items-center gap-2 p-4 justify-center text-gray-400">
                    <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
                    <span className="text-sm">Analyzing your request...</span>
                  </div>
                )}
                {assistResult && !loading && (
                  <div className="space-y-4">
                    {assistResult.explanation && (
                      <div>
                        <h4 className="text-xs font-medium text-gray-400 mb-1.5 uppercase tracking-wide">Explanation</h4>
                        {renderMarkdown(assistResult.explanation)}
                      </div>
                    )}
                    {assistResult.schema_suggestion && (
                      <div>
                        <h4 className="text-xs font-medium text-gray-400 mb-1.5 uppercase tracking-wide">Schema Suggestion</h4>
                        {renderMarkdown(assistResult.schema_suggestion)}
                      </div>
                    )}
                    {assistResult.complete_schema && (
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <h4 className="text-xs font-medium text-gray-400 uppercase tracking-wide">Complete Schema</h4>
                          <Button size="sm" variant="outline" onClick={handleApplySchema} className="text-xs border-indigo-600/50 text-indigo-400 hover:bg-indigo-600/20 h-7">
                            <ArrowLeft className="h-3 w-3 mr-1" /> Apply to Editor
                          </Button>
                        </div>
                        <CodeBlock content={assistResult.complete_schema} />
                      </div>
                    )}
                    {assistResult.recommended_resources && (
                      <div>
                        <h4 className="text-xs font-medium text-gray-400 mb-1.5 uppercase tracking-wide">Recommended Resources</h4>
                        {renderMarkdown(assistResult.recommended_resources)}
                      </div>
                    )}
                    {assistResult.validation_notes && (
                      <div>
                        <h4 className="text-xs font-medium text-gray-400 mb-1.5 uppercase tracking-wide">Validation Notes</h4>
                        {renderMarkdown(assistResult.validation_notes)}
                      </div>
                    )}
                  </div>
                )}
                {!assistResult && !loading && !error && (
                  <div className="flex flex-col items-center justify-center py-12 text-gray-500">
                    <Zap className="h-8 w-8 mb-3 text-gray-600" />
                    <p className="text-sm font-medium">AI Schema Assistant</p>
                    <p className="text-xs text-gray-600 mt-1 text-center max-w-xs">Describe your infrastructure needs in plain English and get a ready-to-use schema</p>
                  </div>
                )}
              </div>
            </ScrollArea>
          </Card>
        </div>
      </div>
    </div>
  )
}

// ─── Validation Screen ───────────────────────────────────────────────────────

function ValidationScreen({
  activeRequest,
  setActiveRequest,
  setRequests,
  onNavigate,
  setActiveAgentId,
}: {
  activeRequest: ProvisioningRequest | null
  setActiveRequest: React.Dispatch<React.SetStateAction<ProvisioningRequest | null>>
  setRequests: React.Dispatch<React.SetStateAction<ProvisioningRequest[]>>
  onNavigate: (screen: Screen) => void
  setActiveAgentId: React.Dispatch<React.SetStateAction<string | null>>
}) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [validationResult, setValidationResult] = useState<ValidationResponse | null>(activeRequest?.validationResult || null)

  useEffect(() => {
    if (activeRequest?.validationResult) {
      setValidationResult(activeRequest.validationResult)
    }
  }, [activeRequest])

  const handleValidate = async () => {
    if (!activeRequest) return
    setLoading(true)
    setError(null)
    setActiveAgentId(AGENT_IDS.validationPlanning)
    try {
      const message = `Validate this infrastructure schema:\n\nProject: ${activeRequest.name}\nEnvironment: ${activeRequest.environment}\nProvider: ${activeRequest.provider}\nDescription: ${activeRequest.description}\n\nSchema:\n${activeRequest.schema}`
      const result: AIAgentResponse = await callAIAgent(message, AGENT_IDS.validationPlanning)
      if (result.success) {
        const data = result?.response?.result
        const vResult: ValidationResponse = {
          validation_status: data?.validation_status ?? '',
          validation_errors: data?.validation_errors ?? '',
          validation_warnings: data?.validation_warnings ?? '',
          terraform_plan: data?.terraform_plan ?? '',
          execution_order: data?.execution_order ?? '',
          module_paths: data?.module_paths ?? '',
          state_backend_config: data?.state_backend_config ?? '',
        }
        setValidationResult(vResult)
        const statusStr = (vResult.validation_status || '').toLowerCase()
        const isPass = statusStr.includes('pass') || statusStr.includes('valid') || statusStr.includes('success')
        const updated: ProvisioningRequest = {
          ...activeRequest,
          validationResult: vResult,
          status: isPass ? 'validated' : 'failed',
        }
        setActiveRequest(updated)
        setRequests(prev => prev.map(r => r.id === activeRequest.id ? updated : r))
      } else {
        setError(result?.error || 'Validation failed')
      }
    } catch (e: any) {
      setError(e?.message || 'An error occurred')
    } finally {
      setLoading(false)
      setActiveAgentId(null)
    }
  }

  const handleApprove = () => {
    if (!activeRequest) return
    const updated: ProvisioningRequest = { ...activeRequest, status: 'approved' }
    setActiveRequest(updated)
    setRequests(prev => prev.map(r => r.id === activeRequest.id ? updated : r))
    onNavigate('execution')
  }

  const statusStr = (validationResult?.validation_status || '').toLowerCase()
  const isPass = statusStr.includes('pass') || statusStr.includes('valid') || statusStr.includes('success')

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Validation & Planning</h1>
          <p className="text-sm text-gray-400 mt-1">
            {activeRequest ? `Validating: ${activeRequest.name}` : 'Select a request from the dashboard'}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => onNavigate('schema')} className="border-gray-700 text-gray-300 hover:bg-gray-800">
            <ArrowLeft className="h-4 w-4 mr-2" /> Edit Schema
          </Button>
          {validationResult && isPass && (
            <Button onClick={handleApprove} className="bg-emerald-600 hover:bg-emerald-500 text-white">
              Approve & Execute <ArrowRight className="h-4 w-4 ml-2" />
            </Button>
          )}
        </div>
      </div>

      {!activeRequest ? (
        <Card className="bg-gray-900/50 border-gray-800">
          <CardContent className="flex flex-col items-center justify-center py-16">
            <Shield className="h-10 w-10 text-gray-600 mb-3" />
            <p className="text-sm text-gray-400">No active request selected</p>
            <p className="text-xs text-gray-600 mt-1">Create a request in the Schema Builder first</p>
            <Button variant="outline" onClick={() => onNavigate('schema')} className="mt-4 border-gray-700 text-gray-300 hover:bg-gray-800">
              Go to Schema Builder
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-1 space-y-4">
            <Card className="bg-gray-900/50 border-gray-800">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-gray-300">Current Schema</CardTitle>
              </CardHeader>
              <CardContent>
                <CodeBlock content={activeRequest.schema} title="schema.json" />
                <div className="mt-3 space-y-2 text-xs text-gray-400">
                  <div className="flex justify-between items-center">
                    <span>Environment</span>
                    <Badge variant="outline" className="border-gray-700 text-gray-300 text-xs capitalize">{activeRequest.environment || 'N/A'}</Badge>
                  </div>
                  <div className="flex justify-between items-center">
                    <span>Provider</span>
                    <span className="text-gray-300">{activeRequest.provider || 'N/A'}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span>Status</span>
                    <span className={cn("px-2 py-0.5 rounded-full text-xs font-medium capitalize", getStatusColor(activeRequest.status))}>{activeRequest.status}</span>
                  </div>
                </div>
                <Button onClick={handleValidate} disabled={loading} className="w-full mt-4 bg-indigo-600 hover:bg-indigo-500 text-white">
                  {loading ? <><Loader2 className="h-4 w-4 animate-spin mr-2" /> Validating...</> : <><Shield className="h-4 w-4 mr-2" /> Run Validation</>}
                </Button>
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-2 space-y-4">
            {error && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-red-950/30 border border-red-800/50">
                <XCircle className="h-4 w-4 text-red-400 flex-shrink-0 mt-0.5" />
                <p className="text-sm text-red-300">{error}</p>
              </div>
            )}
            {loading && (
              <Card className="bg-gray-900/50 border-gray-800">
                <CardContent className="flex items-center justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-indigo-400 mr-3" />
                  <span className="text-sm text-gray-400">Running validation and generating plan...</span>
                </CardContent>
              </Card>
            )}
            {validationResult && !loading && (
              <>
                <Card className="bg-gray-900/50 border-gray-800">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-gray-300">Validation Status</span>
                      <Badge className={cn("text-xs", isPass ? "bg-emerald-600/80 text-emerald-100" : "bg-red-600/80 text-red-100")}>
                        {isPass ? <CheckCircle2 className="h-3 w-3 mr-1" /> : <XCircle className="h-3 w-3 mr-1" />}
                        {validationResult.validation_status || 'Unknown'}
                      </Badge>
                    </div>
                  </CardContent>
                </Card>

                {validationResult.validation_errors && (
                  <Card className="bg-red-950/20 border-red-800/50">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm text-red-300 flex items-center gap-2">
                        <XCircle className="h-4 w-4" /> Validation Errors
                      </CardTitle>
                    </CardHeader>
                    <CardContent>{renderMarkdown(validationResult.validation_errors)}</CardContent>
                  </Card>
                )}

                {validationResult.validation_warnings && (
                  <Card className="bg-amber-950/20 border-amber-800/50">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm text-amber-300 flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4" /> Warnings
                      </CardTitle>
                    </CardHeader>
                    <CardContent>{renderMarkdown(validationResult.validation_warnings)}</CardContent>
                  </Card>
                )}

                {validationResult.terraform_plan && (
                  <Card className="bg-gray-900/50 border-gray-800">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm text-gray-300 flex items-center gap-2">
                        <Terminal className="h-4 w-4 text-indigo-400" /> Terraform Plan
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <CodeBlock content={validationResult.terraform_plan} title="terraform plan" />
                    </CardContent>
                  </Card>
                )}

                {validationResult.execution_order && (
                  <Card className="bg-gray-900/50 border-gray-800">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm text-gray-300 flex items-center gap-2">
                        <Play className="h-4 w-4 text-indigo-400" /> Execution Order
                      </CardTitle>
                    </CardHeader>
                    <CardContent>{renderMarkdown(validationResult.execution_order)}</CardContent>
                  </Card>
                )}

                {validationResult.module_paths && (
                  <Card className="bg-gray-900/50 border-gray-800">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm text-gray-300">Module Paths</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <CodeBlock content={validationResult.module_paths} title="modules" />
                    </CardContent>
                  </Card>
                )}

                {validationResult.state_backend_config && (
                  <Card className="bg-gray-900/50 border-gray-800">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm text-gray-300 flex items-center gap-2">
                        <Database className="h-4 w-4 text-indigo-400" /> State Backend Config
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <CodeBlock content={validationResult.state_backend_config} title="backend.tf" />
                    </CardContent>
                  </Card>
                )}
              </>
            )}
            {!validationResult && !loading && !error && (
              <Card className="bg-gray-900/50 border-gray-800">
                <CardContent className="flex flex-col items-center justify-center py-16">
                  <Shield className="h-10 w-10 text-gray-600 mb-3" />
                  <p className="text-sm text-gray-400">Click "Run Validation" to validate your schema</p>
                  <p className="text-xs text-gray-600 mt-1">The agent will check for errors and generate a Terraform plan</p>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Execution Screen ────────────────────────────────────────────────────────

function ExecutionScreen({
  activeRequest,
  setActiveRequest,
  setRequests,
  onNavigate,
  setActiveAgentId,
}: {
  activeRequest: ProvisioningRequest | null
  setActiveRequest: React.Dispatch<React.SetStateAction<ProvisioningRequest | null>>
  setRequests: React.Dispatch<React.SetStateAction<ProvisioningRequest[]>>
  onNavigate: (screen: Screen) => void
  setActiveAgentId: React.Dispatch<React.SetStateAction<string | null>>
}) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [executionResult, setExecutionResult] = useState<ExecutionResponse | null>(activeRequest?.executionResult || null)

  useEffect(() => {
    if (activeRequest?.executionResult) {
      setExecutionResult(activeRequest.executionResult)
    }
  }, [activeRequest])

  const handleExecute = async () => {
    if (!activeRequest) return
    setLoading(true)
    setError(null)
    setActiveAgentId(AGENT_IDS.execution)
    try {
      const validationInfo = activeRequest.validationResult
        ? `\n\nValidation Result:\n${JSON.stringify(activeRequest.validationResult, null, 2)}`
        : ''
      const message = `Execute the approved infrastructure plan:\n\nProject: ${activeRequest.name}\nEnvironment: ${activeRequest.environment}\nProvider: ${activeRequest.provider}\n\nSchema:\n${activeRequest.schema}${validationInfo}`
      const result: AIAgentResponse = await callAIAgent(message, AGENT_IDS.execution)
      if (result.success) {
        const data = result?.response?.result
        const eResult: ExecutionResponse = {
          execution_steps: data?.execution_steps ?? '',
          init_commands: data?.init_commands ?? '',
          apply_commands: data?.apply_commands ?? '',
          state_config: data?.state_config ?? '',
          rollback_plan: data?.rollback_plan ?? '',
          prerequisites: data?.prerequisites ?? '',
          estimated_duration: data?.estimated_duration ?? '',
        }
        setExecutionResult(eResult)
        const updated: ProvisioningRequest = {
          ...activeRequest,
          executionResult: eResult,
          status: 'applied',
        }
        setActiveRequest(updated)
        setRequests(prev => prev.map(r => r.id === activeRequest.id ? updated : r))
      } else {
        setError(result?.error || 'Execution failed')
        const updated: ProvisioningRequest = { ...activeRequest, status: 'failed' }
        setActiveRequest(updated)
        setRequests(prev => prev.map(r => r.id === activeRequest.id ? updated : r))
      }
    } catch (e: any) {
      setError(e?.message || 'An error occurred')
    } finally {
      setLoading(false)
      setActiveAgentId(null)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Plan Review & Execution</h1>
          <p className="text-sm text-gray-400 mt-1">
            {activeRequest ? `Executing: ${activeRequest.name}` : 'No active request'}
          </p>
        </div>
        <Button variant="outline" onClick={() => onNavigate('validation')} className="border-gray-700 text-gray-300 hover:bg-gray-800">
          <ArrowLeft className="h-4 w-4 mr-2" /> Back to Validation
        </Button>
      </div>

      {!activeRequest ? (
        <Card className="bg-gray-900/50 border-gray-800">
          <CardContent className="flex flex-col items-center justify-center py-16">
            <Terminal className="h-10 w-10 text-gray-600 mb-3" />
            <p className="text-sm text-gray-400">No active request selected</p>
            <Button variant="outline" onClick={() => onNavigate('schema')} className="mt-4 border-gray-700 text-gray-300 hover:bg-gray-800">
              Go to Schema Builder
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          <Card className="bg-gray-900/50 border-gray-800">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm text-gray-300">Approved Plan Summary</CardTitle>
                <Badge className={cn("text-xs capitalize", getStatusColor(activeRequest.status))}>{activeRequest.status}</Badge>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                <div className="p-3 rounded-lg bg-gray-800/40 border border-gray-700/50">
                  <p className="text-xs text-gray-500 mb-1">Project</p>
                  <p className="text-gray-200 font-medium">{activeRequest.name}</p>
                </div>
                <div className="p-3 rounded-lg bg-gray-800/40 border border-gray-700/50">
                  <p className="text-xs text-gray-500 mb-1">Environment</p>
                  <p className="text-gray-200 font-medium capitalize">{activeRequest.environment || 'N/A'}</p>
                </div>
                <div className="p-3 rounded-lg bg-gray-800/40 border border-gray-700/50">
                  <p className="text-xs text-gray-500 mb-1">Provider</p>
                  <p className="text-gray-200 font-medium">{activeRequest.provider || 'N/A'}</p>
                </div>
              </div>
              {!executionResult && (
                <Button onClick={handleExecute} disabled={loading} className="w-full mt-4 bg-indigo-600 hover:bg-indigo-500 text-white">
                  {loading ? <><Loader2 className="h-4 w-4 animate-spin mr-2" /> Executing...</> : <><Play className="h-4 w-4 mr-2" /> Execute Apply</>}
                </Button>
              )}
            </CardContent>
          </Card>

          {error && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-red-950/30 border border-red-800/50">
              <XCircle className="h-4 w-4 text-red-400 flex-shrink-0 mt-0.5" />
              <p className="text-sm text-red-300">{error}</p>
            </div>
          )}

          {loading && (
            <Card className="bg-gray-900/50 border-gray-800">
              <CardContent className="flex flex-col items-center justify-center py-12">
                <Loader2 className="h-8 w-8 animate-spin text-indigo-400 mb-3" />
                <span className="text-sm text-gray-400">Generating execution commands...</span>
                <Progress value={45} className="w-48 mt-3" />
              </CardContent>
            </Card>
          )}

          {executionResult && !loading && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {executionResult.estimated_duration && (
                <Card className="bg-gray-900/50 border-gray-800 lg:col-span-2">
                  <CardContent className="p-4 flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-indigo-600/20">
                      <Clock className="h-5 w-5 text-indigo-400" />
                    </div>
                    <div>
                      <p className="text-xs text-gray-400">Estimated Duration</p>
                      <p className="text-sm text-gray-200 font-medium">{executionResult.estimated_duration}</p>
                    </div>
                  </CardContent>
                </Card>
              )}

              {executionResult.prerequisites && (
                <Card className="bg-gray-900/50 border-gray-800">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-gray-300 flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-amber-400" /> Prerequisites
                    </CardTitle>
                  </CardHeader>
                  <CardContent>{renderMarkdown(executionResult.prerequisites)}</CardContent>
                </Card>
              )}

              {executionResult.execution_steps && (
                <Card className="bg-gray-900/50 border-gray-800">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-gray-300 flex items-center gap-2">
                      <Play className="h-4 w-4 text-indigo-400" /> Execution Steps
                    </CardTitle>
                  </CardHeader>
                  <CardContent>{renderMarkdown(executionResult.execution_steps)}</CardContent>
                </Card>
              )}

              {executionResult.init_commands && (
                <Card className="bg-gray-900/50 border-gray-800">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-gray-300 flex items-center gap-2">
                      <Terminal className="h-4 w-4 text-green-400" /> Init Commands
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <CodeBlock content={executionResult.init_commands} title="terraform init" />
                  </CardContent>
                </Card>
              )}

              {executionResult.apply_commands && (
                <Card className="bg-gray-900/50 border-gray-800">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-gray-300 flex items-center gap-2">
                      <Terminal className="h-4 w-4 text-blue-400" /> Apply Commands
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <CodeBlock content={executionResult.apply_commands} title="terraform apply" />
                  </CardContent>
                </Card>
              )}

              {executionResult.state_config && (
                <Card className="bg-gray-900/50 border-gray-800">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-gray-300 flex items-center gap-2">
                      <Database className="h-4 w-4 text-indigo-400" /> State Config
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <CodeBlock content={executionResult.state_config} title="state backend" />
                  </CardContent>
                </Card>
              )}

              {executionResult.rollback_plan && (
                <Card className="bg-red-950/10 border-red-800/40 lg:col-span-2">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-red-300 flex items-center gap-2">
                      <RefreshCw className="h-4 w-4" /> Rollback Plan
                    </CardTitle>
                  </CardHeader>
                  <CardContent>{renderMarkdown(executionResult.rollback_plan)}</CardContent>
                </Card>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ─── Infra Catalog Screen ────────────────────────────────────────────────────

function InfraCatalogScreen({
  setActiveAgentId,
}: {
  setActiveAgentId: React.Dispatch<React.SetStateAction<string | null>>
}) {
  const [query, setQuery] = useState('')
  const [conversations, setConversations] = useState<CatalogConversation[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const scrollEndRef = useRef<HTMLDivElement>(null)

  const handleAsk = async () => {
    if (!query.trim() || loading) return
    const currentQuery = query
    setQuery('')
    setLoading(true)
    setError(null)
    setActiveAgentId(AGENT_IDS.infraCatalog)
    try {
      const result: AIAgentResponse = await callAIAgent(currentQuery, AGENT_IDS.infraCatalog)
      if (result.success) {
        const data = result?.response?.result
        const cResult: CatalogResponse = {
          answer: data?.answer ?? '',
          related_resources: data?.related_resources ?? '',
          examples: data?.examples ?? '',
          version_info: data?.version_info ?? '',
          compatibility_notes: data?.compatibility_notes ?? '',
        }
        setConversations(prev => [...prev, { id: generateId(), question: currentQuery, response: cResult }])
      } else {
        setError(result?.error || 'Failed to query catalog')
      }
    } catch (e: any) {
      setError(e?.message || 'An error occurred')
    } finally {
      setLoading(false)
      setActiveAgentId(null)
    }
  }

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [conversations, loading])

  return (
    <div className="flex flex-col h-full space-y-4">
      <div className="flex-shrink-0">
        <h1 className="text-2xl font-bold text-white">Infrastructure Catalog</h1>
        <p className="text-sm text-gray-400 mt-1">Ask questions about available providers, resources, versions, and templates</p>
      </div>

      <Card className="flex-1 bg-gray-900/50 border-gray-800 flex flex-col overflow-hidden min-h-0">
        <ScrollArea className="flex-1">
          <div className="p-4">
            {conversations.length === 0 && !loading && !error && (
              <div className="flex flex-col items-center justify-center py-20 text-gray-500">
                <BookOpen className="h-10 w-10 mb-3 text-gray-600" />
                <p className="text-sm font-medium">Infrastructure Catalog</p>
                <p className="text-xs text-gray-600 mt-1 text-center max-w-xs">Ask about available resource types, providers, versions, compatibility, and template structures</p>
              </div>
            )}
            <div className="space-y-6">
              {conversations.map((conv) => (
                <div key={conv.id} className="space-y-3">
                  <div className="flex justify-end">
                    <div className="max-w-[80%] bg-indigo-600/20 border border-indigo-500/30 rounded-xl px-4 py-2.5">
                      <p className="text-sm text-indigo-200">{conv.question}</p>
                    </div>
                  </div>
                  <div className="space-y-3">
                    {conv.response.answer && (
                      <Card className="bg-gray-800/40 border-gray-700">
                        <CardContent className="p-4">
                          <div className="flex items-center gap-2 mb-2">
                            <BookOpen className="h-4 w-4 text-indigo-400" />
                            <span className="text-xs font-medium text-gray-400 uppercase tracking-wide">Answer</span>
                          </div>
                          {renderMarkdown(conv.response.answer)}
                        </CardContent>
                      </Card>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {conv.response.related_resources && (
                        <Card className="bg-gray-800/30 border-gray-700/60">
                          <CardContent className="p-3">
                            <p className="text-xs font-medium text-gray-400 mb-1.5 uppercase tracking-wide">Related Resources</p>
                            {renderMarkdown(conv.response.related_resources)}
                          </CardContent>
                        </Card>
                      )}
                      {conv.response.version_info && (
                        <Card className="bg-gray-800/30 border-gray-700/60">
                          <CardContent className="p-3">
                            <p className="text-xs font-medium text-gray-400 mb-1.5 uppercase tracking-wide">Version Info</p>
                            {renderMarkdown(conv.response.version_info)}
                          </CardContent>
                        </Card>
                      )}
                    </div>
                    {conv.response.examples && (
                      <Card className="bg-gray-800/30 border-gray-700/60">
                        <CardContent className="p-3">
                          <p className="text-xs font-medium text-gray-400 mb-1.5 uppercase tracking-wide">Examples</p>
                          <CodeBlock content={conv.response.examples} />
                        </CardContent>
                      </Card>
                    )}
                    {conv.response.compatibility_notes && (
                      <Card className="bg-gray-800/30 border-gray-700/60">
                        <CardContent className="p-3">
                          <p className="text-xs font-medium text-gray-400 mb-1.5 uppercase tracking-wide">Compatibility Notes</p>
                          {renderMarkdown(conv.response.compatibility_notes)}
                        </CardContent>
                      </Card>
                    )}
                  </div>
                </div>
              ))}
            </div>
            {loading && (
              <div className="flex items-center gap-2 p-4 justify-center text-gray-400 mt-4">
                <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
                <span className="text-sm">Searching catalog...</span>
              </div>
            )}
            {error && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-red-950/30 border border-red-800/50 mt-4">
                <XCircle className="h-4 w-4 text-red-400 flex-shrink-0 mt-0.5" />
                <p className="text-sm text-red-300">{error}</p>
              </div>
            )}
            <div ref={scrollEndRef} />
          </div>
        </ScrollArea>
        <div className="p-3 border-t border-gray-800 flex-shrink-0">
          <div className="flex gap-2">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask about our infrastructure catalog..."
              className="bg-gray-800 border-gray-700 text-gray-200 text-sm flex-1"
              onKeyDown={(e) => e.key === 'Enter' && !loading && handleAsk()}
              disabled={loading}
            />
            <Button onClick={handleAsk} disabled={loading || !query.trim()} className="bg-indigo-600 hover:bg-indigo-500 text-white">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  )
}

// ─── Knowledge Base Screen ───────────────────────────────────────────────────

function KnowledgeBaseScreen() {
  const [documents, setDocuments] = useState<any[]>([])
  const [loadingDocs, setLoadingDocs] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [crawling, setCrawling] = useState(false)
  const [crawlUrl, setCrawlUrl] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const fetchDocs = useCallback(async () => {
    setLoadingDocs(true)
    setError(null)
    try {
      const result = await getDocuments(RAG_ID)
      if (result.success && Array.isArray(result.documents)) {
        setDocuments(result.documents)
      } else {
        setDocuments([])
      }
    } catch (e: any) {
      setError(e?.message || 'Failed to load documents')
    } finally {
      setLoadingDocs(false)
    }
  }, [])

  useEffect(() => {
    fetchDocs()
  }, [fetchDocs])

  const handleUpload = async (files: FileList | File[]) => {
    setUploading(true)
    setError(null)
    setSuccessMsg(null)
    const fileArr = Array.from(files)
    let lastSuccess = ''
    for (const file of fileArr) {
      try {
        const result = await uploadAndTrainDocument(RAG_ID, file)
        if (result.success) {
          lastSuccess = file.name
        } else {
          setError(result.error || `Failed to upload ${file.name}`)
        }
      } catch (e: any) {
        setError(e?.message || `Failed to upload ${file.name}`)
      }
    }
    if (lastSuccess) {
      setSuccessMsg(`Uploaded successfully: ${lastSuccess}`)
    }
    setUploading(false)
    await fetchDocs()
  }

  const handleDelete = async (fileName: string) => {
    if (!fileName) return
    setError(null)
    try {
      const result = await deleteDocuments(RAG_ID, [fileName])
      if (result.success) {
        setSuccessMsg(`Deleted: ${fileName}`)
        await fetchDocs()
      } else {
        setError(result.error || 'Failed to delete document')
      }
    } catch (e: any) {
      setError(e?.message || 'Failed to delete')
    }
  }

  const handleCrawl = async () => {
    if (!crawlUrl.trim()) return
    setCrawling(true)
    setError(null)
    setSuccessMsg(null)
    try {
      const result = await crawlWebsite(RAG_ID, crawlUrl)
      if (result.success) {
        setSuccessMsg(`Crawled: ${crawlUrl}`)
        setCrawlUrl('')
        await fetchDocs()
      } else {
        setError(result.error || 'Failed to crawl website')
      }
    } catch (e: any) {
      setError(e?.message || 'Failed to crawl')
    } finally {
      setCrawling(false)
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer.files.length > 0) {
      handleUpload(e.dataTransfer.files)
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-white">Knowledge Base</h1>
        <p className="text-sm text-gray-400 mt-1">Upload documents and crawl websites to expand infrastructure knowledge</p>
      </div>

      {error && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-red-950/30 border border-red-800/50">
          <XCircle className="h-4 w-4 text-red-400 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-red-300 flex-1">{error}</p>
          <button onClick={() => setError(null)} className="text-red-400 hover:text-red-300 flex-shrink-0"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}
      {successMsg && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-emerald-950/30 border border-emerald-800/50">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-emerald-300 flex-1">{successMsg}</p>
          <button onClick={() => setSuccessMsg(null)} className="text-emerald-400 hover:text-emerald-300 flex-shrink-0"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="bg-gray-900/50 border-gray-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-gray-300 flex items-center gap-2">
              <Upload className="h-4 w-4 text-indigo-400" /> Upload Documents
            </CardTitle>
            <CardDescription className="text-xs text-gray-500">Supported formats: PDF, DOCX, TXT</CardDescription>
          </CardHeader>
          <CardContent>
            <div
              onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={cn(
                "border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all duration-200",
                dragOver ? "border-indigo-500 bg-indigo-950/20" : "border-gray-700 hover:border-gray-600 hover:bg-gray-800/30"
              )}
            >
              {uploading ? (
                <Loader2 className="h-8 w-8 animate-spin text-indigo-400 mx-auto mb-2" />
              ) : (
                <Upload className="h-8 w-8 text-gray-500 mx-auto mb-2" />
              )}
              <p className="text-sm text-gray-400">
                {uploading ? 'Uploading...' : 'Drop files here or click to browse'}
              </p>
              <p className="text-xs text-gray-600 mt-1">PDF, DOCX, TXT files</p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.txt"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  handleUpload(e.target.files)
                  e.target.value = ''
                }
              }}
            />
          </CardContent>
        </Card>

        <Card className="bg-gray-900/50 border-gray-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-gray-300 flex items-center gap-2">
              <Globe className="h-4 w-4 text-indigo-400" /> Crawl Website
            </CardTitle>
            <CardDescription className="text-xs text-gray-500">Add website content to your knowledge base</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-2">
              <Input
                value={crawlUrl}
                onChange={(e) => setCrawlUrl(e.target.value)}
                placeholder="https://docs.example.com"
                className="bg-gray-800 border-gray-700 text-gray-200 text-sm flex-1"
                disabled={crawling}
                onKeyDown={(e) => e.key === 'Enter' && !crawling && handleCrawl()}
              />
              <Button onClick={handleCrawl} disabled={crawling || !crawlUrl.trim()} className="bg-indigo-600 hover:bg-indigo-500 text-white">
                {crawling ? <Loader2 className="h-4 w-4 animate-spin" /> : <Globe className="h-4 w-4" />}
              </Button>
            </div>
            <p className="text-xs text-gray-600">Enter a URL to crawl and index its content for the knowledge base</p>
          </CardContent>
        </Card>
      </div>

      <Card className="bg-gray-900/50 border-gray-800">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm text-gray-300 flex items-center gap-2">
              <FileText className="h-4 w-4 text-indigo-400" /> Documents
            </CardTitle>
            <Button variant="ghost" size="sm" onClick={fetchDocs} disabled={loadingDocs} className="text-gray-400 hover:text-gray-200 h-8 w-8 p-0">
              <RefreshCw className={cn("h-3.5 w-3.5", loadingDocs && "animate-spin")} />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {loadingDocs ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-400 mr-2" />
              <span className="text-sm text-gray-400">Loading documents...</span>
            </div>
          ) : documents.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-gray-500">
              <Database className="h-8 w-8 mb-2 text-gray-600" />
              <p className="text-sm">No documents yet</p>
              <p className="text-xs text-gray-600 mt-1">Upload files or crawl a website to add content</p>
            </div>
          ) : (
            <div className="space-y-2">
              {documents.map((doc: any, idx: number) => (
                <div key={doc?.id || `doc-${idx}`} className="flex items-center justify-between p-3 rounded-lg bg-gray-800/40 border border-gray-700/50">
                  <div className="flex items-center gap-3 min-w-0">
                    <FileText className="h-4 w-4 text-gray-400 flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm text-gray-200 truncate">{doc?.fileName || 'Unknown'}</p>
                      <div className="flex items-center gap-2 text-xs text-gray-500 mt-0.5">
                        {doc?.fileType && <span className="uppercase">{doc.fileType}</span>}
                        {doc?.status && (
                          <Badge variant="outline" className={cn("text-xs", doc.status === 'active' ? 'text-emerald-400 border-emerald-700' : doc.status === 'processing' ? 'text-amber-400 border-amber-700' : 'text-gray-400 border-gray-700')}>
                            {doc.status}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => handleDelete(doc?.fileName || '')} className="text-gray-500 hover:text-red-400 h-8 w-8 p-0 flex-shrink-0">
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

// ─── Agent Status Bar ────────────────────────────────────────────────────────

function AgentStatusBar({ activeAgentId }: { activeAgentId: string | null }) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="border-t border-gray-800 bg-gray-900/60 flex-shrink-0">
      <button onClick={() => setExpanded(!expanded)} className="w-full flex items-center justify-between px-4 py-2 text-xs text-gray-400 hover:text-gray-300 transition-colors">
        <div className="flex items-center gap-2">
          <Server className="h-3.5 w-3.5" />
          <span>AI Agents ({AGENTS_INFO.length})</span>
          {activeAgentId && (
            <span className="flex items-center gap-1 text-indigo-400">
              <Loader2 className="h-3 w-3 animate-spin" />
              {AGENTS_INFO.find(a => a.id === activeAgentId)?.name || 'Agent'} active
            </span>
          )}
        </div>
        {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
      </button>
      {expanded && (
        <div className="px-4 pb-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {AGENTS_INFO.map((agent) => (
            <div key={agent.id} className={cn("flex items-center gap-2 p-2 rounded-lg border text-xs", activeAgentId === agent.id ? "border-indigo-500/40 bg-indigo-950/20" : "border-gray-800 bg-gray-800/30")}>
              <div className={cn("w-1.5 h-1.5 rounded-full flex-shrink-0", activeAgentId === agent.id ? "bg-indigo-400 animate-pulse" : "bg-gray-600")} />
              <div className="min-w-0">
                <p className={cn("font-medium truncate", activeAgentId === agent.id ? "text-indigo-300" : "text-gray-400")}>{agent.name}</p>
                <p className="text-gray-600 truncate">{agent.purpose}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Main Page Component ─────────────────────────────────────────────────────

export default function Page() {
  const [currentScreen, setCurrentScreen] = useState<Screen>('dashboard')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [requests, setRequests] = useState<ProvisioningRequest[]>([])
  const [activeRequest, setActiveRequest] = useState<ProvisioningRequest | null>(null)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [showSample, setShowSample] = useState(false)

  const handleNewRequest = () => {
    setActiveRequest(null)
    setCurrentScreen('schema')
  }

  const handleSelectRequest = (req: ProvisioningRequest) => {
    setActiveRequest(req)
    if (req.status === 'draft') {
      setCurrentScreen('schema')
    } else if (req.status === 'validated' || req.status === 'failed') {
      setCurrentScreen('validation')
    } else if (req.status === 'planned' || req.status === 'approved' || req.status === 'applied') {
      setCurrentScreen('execution')
    } else {
      setCurrentScreen('schema')
    }
  }

  const handleNavigate = (screen: Screen) => {
    setCurrentScreen(screen)
  }

  const renderScreen = () => {
    switch (currentScreen) {
      case 'dashboard':
        return (
          <DashboardScreen
            requests={requests}
            onNewRequest={handleNewRequest}
            onSelectRequest={handleSelectRequest}
            showSample={showSample}
          />
        )
      case 'schema':
        return (
          <SchemaBuilderScreen
            requests={requests}
            setRequests={setRequests}
            onNavigate={handleNavigate}
            activeRequest={activeRequest}
            setActiveRequest={setActiveRequest}
            setActiveAgentId={setActiveAgentId}
          />
        )
      case 'validation':
        return (
          <ValidationScreen
            activeRequest={activeRequest}
            setActiveRequest={setActiveRequest}
            setRequests={setRequests}
            onNavigate={handleNavigate}
            setActiveAgentId={setActiveAgentId}
          />
        )
      case 'execution':
        return (
          <ExecutionScreen
            activeRequest={activeRequest}
            setActiveRequest={setActiveRequest}
            setRequests={setRequests}
            onNavigate={handleNavigate}
            setActiveAgentId={setActiveAgentId}
          />
        )
      case 'catalog':
        return (
          <InfraCatalogScreen
            setActiveAgentId={setActiveAgentId}
          />
        )
      case 'knowledge':
        return <KnowledgeBaseScreen />
      default:
        return null
    }
  }

  return (
    <ErrorBoundary>
      <div className="flex h-screen bg-gray-950 text-gray-100 overflow-hidden">
        <SidebarNav
          currentScreen={currentScreen}
          onNavigate={handleNavigate}
          collapsed={sidebarCollapsed}
          onToggle={() => setSidebarCollapsed(prev => !prev)}
        />

        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <header className="flex items-center justify-between px-6 py-3 border-b border-gray-800 bg-gray-900/40 backdrop-blur flex-shrink-0">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <Zap className="h-5 w-5 text-indigo-400" />
                <h1 className="text-lg font-bold text-white tracking-tight">InfraForge</h1>
              </div>
              <Separator orientation="vertical" className="h-5 bg-gray-700" />
              <span className="text-xs text-gray-500 hidden sm:inline">Self-Service Infrastructure Provisioning</span>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <Label htmlFor="sample-toggle" className="text-xs text-gray-400 cursor-pointer">Sample Data</Label>
                <Switch
                  id="sample-toggle"
                  checked={showSample}
                  onCheckedChange={setShowSample}
                />
              </div>
            </div>
          </header>

          <main className="flex-1 overflow-y-auto p-6">
            {renderScreen()}
          </main>

          <AgentStatusBar activeAgentId={activeAgentId} />
        </div>
      </div>
    </ErrorBoundary>
  )
}
