import { useState, useEffect, useMemo } from 'react';
import {
  Container,
  Box,
  Paper,
  Typography,
  Stepper,
  Step,
  StepLabel,
  Button,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  CircularProgress,
  Alert,
  Chip,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Divider,
  IconButton,
  Tooltip,
  Collapse,
} from '@mui/material';
import {
  ArrowBack as ArrowBackIcon,
  ArrowForward as ArrowForwardIcon,
  CloudDownload as ImportIcon,
  Visibility as PreviewIcon,
  CheckCircle as FoundIcon,
  Cancel as MissingIcon,
  ExpandMore as ExpandMoreIcon,
  ExpandLess as ExpandLessIcon,
  Edit as EditIcon,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useConnections } from '../hooks/useConnections';
import { usePermissions } from '../hooks/usePermissions';
import { previewExternalOntology, importExternalOntology } from '../services/api';
import type {
  DataConnection,
  ExternalOntologyPreviewResult,
} from '../types';

const STEPS = ['Connect to Neo4j', 'Review Preview', 'Configure Import', 'Import'];

export default function ImportExternalOntologyPage() {
  const navigate = useNavigate();
  const { hasPermission } = usePermissions();
  const canWrite = hasPermission('ontologies:write');

  const [activeStep, setActiveStep] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // ── Step 1: Neo4j connection fields ──
  const [neo4jUri, setNeo4jUri] = useState('bolt://host.docker.internal:7687');
  const [neo4jUser, setNeo4jUser] = useState('neo4j');
  const [neo4jPassword, setNeo4jPassword] = useState('');
  const [neo4jDatabase, setNeo4jDatabase] = useState('');
  const [isPreviewing, setIsPreviewing] = useState(false);

  // ── Step 2: Preview results ──
  const [preview, setPreview] = useState<ExternalOntologyPreviewResult | null>(null);
  const [showRelationships, setShowRelationships] = useState(false);

  // ── Step 3: Configure ──
  const [selectedConnection, setSelectedConnection] = useState<DataConnection | null>(null);
  const [ontologyName, setOntologyName] = useState('');
  const [ontologyDescription, setOntologyDescription] = useState('');
  const [targetDatabase, setTargetDatabase] = useState('');
  const [targetSchema, setTargetSchema] = useState('');
  const [tableMappings, setTableMappings] = useState<Record<string, string>>({});
  const [editingMapping, setEditingMapping] = useState<string | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<ExternalOntologyPreviewResult | null>(null);

  // ── Step 4: Import ──
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ id: string; name: string; status: string } | null>(null);

  // Connections for the picker
  const { connections, fetchConnections, isLoading: connectionsLoading } = useConnections();

  const testedConnections = useMemo(
    () => connections.filter((conn) => conn.lastTestResult === true),
    [connections],
  );

  useEffect(() => {
    fetchConnections({ pageSize: 100 });
  }, [fetchConnections]);

  // Auto-populate name from Neo4j database
  useEffect(() => {
    if (neo4jDatabase && !ontologyName) {
      setOntologyName(neo4jDatabase);
    }
  }, [neo4jDatabase, ontologyName]);

  // ────────────────────────────────────────
  //  Step 1 → 2: Preview
  // ────────────────────────────────────────
  const canPreview = neo4jUri.trim() && neo4jUser.trim() && neo4jPassword.trim();

  const handlePreview = async () => {
    setError(null);
    setIsPreviewing(true);
    try {
      const result = await previewExternalOntology({
        neo4jUri: neo4jUri.trim(),
        neo4jUser: neo4jUser.trim(),
        neo4jPassword,
        neo4jDatabase: neo4jDatabase.trim() || undefined,
      });
      setPreview(result);
      setActiveStep(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to preview external graph');
    } finally {
      setIsPreviewing(false);
    }
  };

  // ────────────────────────────────────────
  //  Step 3: Validate tables against connection
  // ────────────────────────────────────────
  const handleValidateTables = async () => {
    if (!selectedConnection) return;
    setError(null);
    setIsValidating(true);
    try {
      const result = await previewExternalOntology({
        neo4jUri: neo4jUri.trim(),
        neo4jUser: neo4jUser.trim(),
        neo4jPassword,
        neo4jDatabase: neo4jDatabase.trim() || undefined,
        connectionId: selectedConnection.id,
        targetDatabase: targetDatabase.trim() || undefined,
        targetSchema: targetSchema.trim() || undefined,
      });
      setValidationResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Table validation failed');
    } finally {
      setIsValidating(false);
    }
  };

  // ────────────────────────────────────────
  //  Step 4: Import
  // ────────────────────────────────────────
  const canImport = canWrite && ontologyName.trim() && selectedConnection;

  const handleImport = async () => {
    if (!selectedConnection) return;
    setError(null);
    setIsImporting(true);
    try {
      // Build non-empty tableMappings
      const mappings = Object.fromEntries(
        Object.entries(tableMappings).filter(([, v]) => v.trim()),
      );

      const result = await importExternalOntology({
        name: ontologyName.trim(),
        description: ontologyDescription.trim() || undefined,
        connectionId: selectedConnection.id,
        neo4jUri: neo4jUri.trim(),
        neo4jUser: neo4jUser.trim(),
        neo4jPassword,
        neo4jDatabase: neo4jDatabase.trim() || undefined,
        targetDatabase: targetDatabase.trim() || undefined,
        targetSchema: targetSchema.trim() || undefined,
        tableMappings: Object.keys(mappings).length > 0 ? mappings : undefined,
      });
      setImportResult({ id: result.id, name: result.name, status: result.status });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setIsImporting(false);
    }
  };

  // ────────────────────────────────────────
  //  Navigation
  // ────────────────────────────────────────
  const handleBack = () => {
    setError(null);
    if (activeStep > 0) setActiveStep(activeStep - 1);
  };

  // ────────────────────────────────────────
  //  Table-mapping helpers
  // ────────────────────────────────────────
  const handleMappingChange = (originalSource: string, newSource: string) => {
    setTableMappings((prev) => ({ ...prev, [originalSource]: newSource }));
  };

  const activeMappingCount = Object.values(tableMappings).filter((v) => v.trim()).length;

  // Build a quick lookup from validation results
  const validationLookup = useMemo(() => {
    if (!validationResult?.tableValidation) return null;
    const found = new Set(validationResult.tableValidation.found.map((s) => s.toLowerCase()));
    const missing = new Set(validationResult.tableValidation.missing.map((s) => s.toLowerCase()));
    return { found, missing };
  }, [validationResult]);

  // ────────────────────────────────────────
  //  Render
  // ────────────────────────────────────────
  return (
    <Container maxWidth="md">
      <Box sx={{ py: 4 }}>
        <Button
          startIcon={<ArrowBackIcon />}
          onClick={() => navigate('/ontologies')}
          sx={{ mb: 2 }}
        >
          Back to Ontologies
        </Button>

        <Typography variant="h4" component="h1" gutterBottom>
          Import External Ontology
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ mb: 3 }}>
          Import an ontology from an external Neo4j knowledge graph with OSI semantic YAMLs
        </Typography>

        <Stepper activeStep={activeStep} sx={{ mb: 4 }}>
          {STEPS.map((label) => (
            <Step key={label}>
              <StepLabel>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>

        {error && (
          <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError(null)}>
            {error}
          </Alert>
        )}

        {/* ═══════════ Step 0: Connect ═══════════ */}
        {activeStep === 0 && (
          <Paper sx={{ p: 3 }}>
            <Typography variant="h6" gutterBottom>
              Neo4j Connection Details
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
              Enter the connection details for the external Neo4j graph containing OSI semantic YAMLs.
            </Typography>

            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
              <TextField
                label="Bolt URI"
                value={neo4jUri}
                onChange={(e) => setNeo4jUri(e.target.value)}
                placeholder="bolt://host.docker.internal:7687"
                helperText="Use host.docker.internal instead of localhost when Neo4j runs on the host machine"
                fullWidth
                required
              />
              <Box sx={{ display: 'flex', gap: 2 }}>
                <TextField
                  label="Username"
                  value={neo4jUser}
                  onChange={(e) => setNeo4jUser(e.target.value)}
                  sx={{ flex: 1 }}
                  required
                />
                <TextField
                  label="Password"
                  type="password"
                  value={neo4jPassword}
                  onChange={(e) => setNeo4jPassword(e.target.value)}
                  sx={{ flex: 1 }}
                  required
                />
              </Box>
              <TextField
                label="Database (optional)"
                value={neo4jDatabase}
                onChange={(e) => setNeo4jDatabase(e.target.value)}
                placeholder="neo4j"
                helperText="Leave empty to use the default database"
                fullWidth
              />
            </Box>

            <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 3 }}>
              <Button
                variant="contained"
                endIcon={isPreviewing ? <CircularProgress size={20} color="inherit" /> : <PreviewIcon />}
                onClick={handlePreview}
                disabled={!canPreview || isPreviewing}
              >
                {isPreviewing ? 'Connecting…' : 'Preview Graph'}
              </Button>
            </Box>
          </Paper>
        )}

        {/* ═══════════ Step 1: Review ═══════════ */}
        {activeStep === 1 && preview && (
          <Paper sx={{ p: 3 }}>
            <Typography variant="h6" gutterBottom>
              Graph Preview
            </Typography>

            {/* Stats summary */}
            <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 3 }}>
              <Chip
                label={`${preview.stats.datasetsExtracted} Datasets`}
                color="primary"
                variant="outlined"
              />
              <Chip
                label={`${preview.stats.totalFields} Fields`}
                color="primary"
                variant="outlined"
              />
              <Chip
                label={`${preview.stats.relationshipsTranslated} Relationships`}
                color="primary"
                variant="outlined"
              />
              {preview.stats.skippedEntities.length > 0 && (
                <Chip
                  label={`${preview.stats.skippedEntities.length} Skipped Entities`}
                  color="warning"
                  variant="outlined"
                />
              )}
            </Box>

            {/* Datasets table */}
            <Typography variant="subtitle1" sx={{ mb: 1, fontWeight: 600 }}>
              Datasets
            </Typography>
            <TableContainer sx={{ mb: 3 }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Name</TableCell>
                    <TableCell>Source</TableCell>
                    <TableCell align="right">Fields</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {preview.datasets.map((ds) => (
                    <TableRow key={ds.name}>
                      <TableCell sx={{ fontWeight: 500 }}>{ds.name}</TableCell>
                      <TableCell>
                        <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                          {ds.source}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">{ds.fieldCount}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>

            {/* Relationships (collapsible) */}
            <Box
              sx={{ display: 'flex', alignItems: 'center', cursor: 'pointer', mb: 1 }}
              onClick={() => setShowRelationships(!showRelationships)}
            >
              <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                Relationships ({preview.relationships.length})
              </Typography>
              <IconButton size="small">
                {showRelationships ? <ExpandLessIcon /> : <ExpandMoreIcon />}
              </IconButton>
            </Box>
            <Collapse in={showRelationships}>
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Name</TableCell>
                      <TableCell>From → To</TableCell>
                      <TableCell>Join Columns</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {preview.relationships.map((rel) => (
                      <TableRow key={rel.name}>
                        <TableCell sx={{ fontWeight: 500 }}>{rel.name}</TableCell>
                        <TableCell>
                          {rel.from} → {rel.to}
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                            {rel.fromColumns.join(', ')} = {rel.toColumns.join(', ')}
                          </Typography>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Collapse>

            <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 3 }}>
              <Button startIcon={<ArrowBackIcon />} onClick={handleBack}>
                Back
              </Button>
              <Button
                variant="contained"
                endIcon={<ArrowForwardIcon />}
                onClick={() => setActiveStep(2)}
              >
                Configure Import
              </Button>
            </Box>
          </Paper>
        )}

        {/* ═══════════ Step 2: Configure ═══════════ */}
        {activeStep === 2 && preview && (
          <Paper sx={{ p: 3 }}>
            <Typography variant="h6" gutterBottom>
              Configure Import
            </Typography>

            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, mb: 3 }}>
              <TextField
                label="Ontology Name"
                value={ontologyName}
                onChange={(e) => setOntologyName(e.target.value)}
                required
                fullWidth
              />
              <TextField
                label="Description (optional)"
                value={ontologyDescription}
                onChange={(e) => setOntologyDescription(e.target.value)}
                multiline
                rows={2}
                fullWidth
              />

              <Divider sx={{ my: 1 }} />
              <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                Target Data Connection
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Select the database connection this ontology will query against.
              </Typography>

              <FormControl fullWidth required>
                <InputLabel>Connection</InputLabel>
                <Select
                  value={selectedConnection?.id || ''}
                  onChange={(e) => {
                    const conn = testedConnections.find((c) => c.id === e.target.value);
                    setSelectedConnection(conn || null);
                    setValidationResult(null);
                    if (conn?.databaseName) {
                      setTargetDatabase(conn.databaseName);
                    }
                  }}
                  label="Connection"
                  disabled={connectionsLoading}
                >
                  {testedConnections.map((conn) => (
                    <MenuItem key={conn.id} value={conn.id}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        {conn.name}
                        <Chip label={conn.dbType} size="small" sx={{ ml: 1 }} />
                      </Box>
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              <Box sx={{ display: 'flex', gap: 2 }}>
                <TextField
                  label="Target Database"
                  value={targetDatabase}
                  onChange={(e) => setTargetDatabase(e.target.value)}
                  helperText="Defaults to the connection's database"
                  sx={{ flex: 1 }}
                />
                <TextField
                  label="Target Schema"
                  value={targetSchema}
                  onChange={(e) => setTargetSchema(e.target.value)}
                  placeholder="public"
                  helperText="Defaults to 'public' for Postgres"
                  sx={{ flex: 1 }}
                />
              </Box>

              {selectedConnection && (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <Button
                    variant="outlined"
                    size="small"
                    onClick={handleValidateTables}
                    disabled={isValidating}
                    startIcon={isValidating ? <CircularProgress size={16} /> : undefined}
                  >
                    {isValidating ? 'Validating…' : 'Validate Tables'}
                  </Button>
                  {validationResult?.tableValidation && !validationResult.tableValidation.skipped && (
                    <Typography variant="body2" color="text.secondary">
                      {validationResult.tableValidation.found.length} found,{' '}
                      {validationResult.tableValidation.missing.length} missing
                    </Typography>
                  )}
                </Box>
              )}
            </Box>

            {/* Table Mappings */}
            <Divider sx={{ my: 2 }} />
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                Table Mappings
              </Typography>
              {activeMappingCount > 0 && (
                <Chip label={`${activeMappingCount} mapped`} size="small" color="info" />
              )}
            </Box>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Optionally remap table sources from the external graph to different table names in the target database.
            </Typography>

            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Original Source</TableCell>
                    <TableCell>Mapped To</TableCell>
                    <TableCell align="center" sx={{ width: 100 }}>
                      Status
                    </TableCell>
                    <TableCell sx={{ width: 50 }} />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {preview.datasets.map((ds) => {
                    const isEditing = editingMapping === ds.source;
                    const mappedValue = tableMappings[ds.source] || '';
                    const effectiveSource = mappedValue || ds.source;

                    // Determine validation status
                    let statusIcon = null;
                    if (validationLookup) {
                      if (validationLookup.found.has(ds.source.toLowerCase())) {
                        statusIcon = (
                          <Tooltip title="Table found">
                            <FoundIcon color="success" fontSize="small" />
                          </Tooltip>
                        );
                      } else if (validationLookup.missing.has(ds.source.toLowerCase())) {
                        statusIcon = (
                          <Tooltip title="Table not found">
                            <MissingIcon color="error" fontSize="small" />
                          </Tooltip>
                        );
                      }
                    }

                    return (
                      <TableRow key={ds.source}>
                        <TableCell>
                          <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                            {ds.source}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          {isEditing ? (
                            <TextField
                              size="small"
                              value={mappedValue}
                              onChange={(e) => handleMappingChange(ds.source, e.target.value)}
                              onBlur={() => setEditingMapping(null)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') setEditingMapping(null);
                              }}
                              placeholder={ds.source}
                              autoFocus
                              fullWidth
                              sx={{ '& input': { fontFamily: 'monospace', fontSize: '0.875rem' } }}
                            />
                          ) : (
                            <Typography
                              variant="body2"
                              sx={{
                                fontFamily: 'monospace',
                                color: mappedValue ? 'info.main' : 'text.disabled',
                              }}
                            >
                              {effectiveSource}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell align="center">{statusIcon}</TableCell>
                        <TableCell>
                          <Tooltip title="Edit mapping">
                            <IconButton size="small" onClick={() => setEditingMapping(ds.source)}>
                              <EditIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>

            <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 3 }}>
              <Button startIcon={<ArrowBackIcon />} onClick={handleBack}>
                Back
              </Button>
              <Button
                variant="contained"
                endIcon={<ArrowForwardIcon />}
                onClick={() => setActiveStep(3)}
                disabled={!canImport}
              >
                Review & Import
              </Button>
            </Box>
          </Paper>
        )}

        {/* ═══════════ Step 3: Import ═══════════ */}
        {activeStep === 3 && preview && (
          <Paper sx={{ p: 3 }}>
            <Typography variant="h6" gutterBottom>
              Review & Import
            </Typography>

            {/* Summary */}
            <Box sx={{ mb: 3 }}>
              <Typography variant="body1">
                <strong>Name:</strong> {ontologyName}
              </Typography>
              {ontologyDescription && (
                <Typography variant="body1">
                  <strong>Description:</strong> {ontologyDescription}
                </Typography>
              )}
              <Typography variant="body1">
                <strong>Connection:</strong> {selectedConnection?.name}{' '}
                <Chip label={selectedConnection?.dbType} size="small" sx={{ ml: 0.5 }} />
              </Typography>
              <Typography variant="body1">
                <strong>Datasets:</strong> {preview.stats.datasetsExtracted} ({preview.stats.totalFields} fields)
              </Typography>
              <Typography variant="body1">
                <strong>Relationships:</strong> {preview.stats.relationshipsTranslated}
              </Typography>
              {activeMappingCount > 0 && (
                <Typography variant="body1">
                  <strong>Table Mappings:</strong> {activeMappingCount} table(s) remapped
                </Typography>
              )}
            </Box>

            {importResult ? (
              <Alert
                severity="success"
                sx={{ mb: 3 }}
                action={
                  <Button
                    color="inherit"
                    size="small"
                    onClick={() => navigate(`/ontologies/${importResult.id}`)}
                  >
                    View Ontology
                  </Button>
                }
              >
                Ontology &ldquo;{importResult.name}&rdquo; imported successfully!
              </Alert>
            ) : (
              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                <Button startIcon={<ArrowBackIcon />} onClick={handleBack} disabled={isImporting}>
                  Back
                </Button>
                <Button
                  variant="contained"
                  color="primary"
                  startIcon={
                    isImporting ? <CircularProgress size={20} color="inherit" /> : <ImportIcon />
                  }
                  onClick={handleImport}
                  disabled={isImporting}
                >
                  {isImporting ? 'Importing…' : 'Import Ontology'}
                </Button>
              </Box>
            )}
          </Paper>
        )}
      </Box>
    </Container>
  );
}
